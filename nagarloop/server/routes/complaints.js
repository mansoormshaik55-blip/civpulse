import express from "express";
import { Complaint, Department, Notification, User } from "../models/index.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";
import { smartRouteAndPrioritize } from "../services/aiService.js";

const router = express.Router();

router.get("/", async (req, res) => {
  const { category, status, locality, search } = req.query;
  const filter = {};
  if (category) filter.category = category;
  if (status) filter.status = status;
  if (locality) filter.locality = locality;
  if (search) {
    filter.$or = [
      { complaintCode: new RegExp(search, "i") },
      { title: new RegExp(search, "i") },
      { locality: new RegExp(search, "i") },
    ];
  }
  const items = await Complaint.find(filter)
    .populate("departmentId", "name")
    .populate("assignedWorkerId", "name")
    .sort({ createdAt: -1 });
  res.json({ complaints: items });
});

router.get("/mine", requireAuth, async (req, res) => {
  const items = await Complaint.find({ userId: req.user._id })
    .populate("departmentId", "name")
    .sort({ createdAt: -1 });
  res.json({ complaints: items });
});

router.get("/:id", async (req, res) => {
  const query = req.params.id.startsWith("NL-")
    ? { complaintCode: req.params.id }
    : { _id: req.params.id };
  const item = await Complaint.findOne(query)
    .populate("userId", "name")
    .populate("departmentId", "name contactPhone")
    .populate("assignedWorkerId", "name");
  if (!item) return res.status(404).json({ error: "Complaint not found" });
  res.json({ complaint: item });
});

router.post("/", requireAuth, upload.single("photo"), async (req, res) => {
  try {
    const { title, category, description, voiceTranscript, locality, landmark, lat, lng, anonymous } = req.body;
    if (!title || !category || !description || !locality || !lat || !lng) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const ai = smartRouteAndPrioritize({ category, description, title });
    const dept = await Department.findOne({ name: ai.suggestedDepartment });
    const count = await Complaint.countDocuments();
    const complaintCode = `NL-2026-${String(count + 1).padStart(4, "0")}`;

    const complaint = await Complaint.create({
      complaintCode,
      userId: req.user._id,
      anonymous: anonymous === "true" || anonymous === true,
      title,
      category,
      description,
      voiceTranscript: voiceTranscript || "",
      locality,
      landmark: landmark || "",
      location: { lat: Number(lat), lng: Number(lng) },
      beforePhotos: req.file ? [`/uploads/${req.file.filename}`] : [],
      priority: ai.priority,
      departmentId: dept ? dept._id : null,
      history: [{ status: "Submitted", changedBy: req.user.name, note: "Complaint registered" }],
    });

    // Gamification: +10 points and First Report badge
    const user = await User.findById(req.user._id);
    user.points += 10;
    if (!user.badges.includes("First Report")) user.badges.push("First Report");
    if (user.points >= 50 && !user.badges.includes("Active Citizen")) user.badges.push("Active Citizen");
    await user.save();

    await Notification.create({
      userId: req.user._id,
      type: "status",
      message: `Complaint ${complaintCode} submitted and routed to ${ai.suggestedDepartment}.`,
    });

    res.status(201).json({ complaint });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/vote", requireAuth, async (req, res) => {
  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return res.status(404).json({ error: "Not found" });
  const already = complaint.upvotes.some((u) => u.toString() === req.user._id.toString());
  if (already) return res.status(400).json({ error: "Already upvoted" });

  complaint.upvotes.push(req.user._id);
  if (complaint.upvotes.length >= 5 && complaint.priority === "Medium") {
    complaint.priority = "High";
  }
  await complaint.save();
  res.json({ upvotesCount: complaint.upvotes.length, priority: complaint.priority });
});

router.post("/:id/verify", requireAuth, async (req, res) => {
  const { status, remarks } = req.body; // Verified | Disputed
  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return res.status(404).json({ error: "Not found" });

  complaint.verifications.push({ userId: req.user._id, status, remarks });
  if (status === "Verified") {
    complaint.status = "Community Verified";
    complaint.history.push({ status: "Community Verified", changedBy: req.user.name, note: remarks || "Verified by citizen" });
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { points: 5 },
      $addToSet: { badges: "Issue Verifier" },
    });
  } else {
    complaint.status = "Under Review";
    complaint.history.push({ status: "Under Review", changedBy: req.user.name, note: `Disputed: ${remarks || "Still unresolved"}` });
  }
  await complaint.save();
  res.json({ complaint });
});

router.post("/:id/escalate", requireAuth, async (req, res) => {
  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return res.status(404).json({ error: "Not found" });
  complaint.escalated = true;
  complaint.priority = "Critical";
  complaint.history.push({ status: complaint.status, changedBy: req.user.name, note: "Escalated to Administrator" });
  await complaint.save();
  res.json({ complaint });
});

router.delete("/:id", requireAuth, async (req, res) => {
  if (req.user.role !== "citizen") {
    return res.status(403).json({ error: "Only citizens can delete their own complaints" });
  }

  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  if (complaint.userId.toString() !== req.user._id.toString()) {
    return res.status(403).json({ error: "You can only delete your own complaints" });
  }
  if (!["Resolved", "Community Verified"].includes(complaint.status)) {
    return res.status(400).json({ error: "Only completed complaints can be deleted" });
  }

  await Complaint.findByIdAndDelete(req.params.id);
  res.json({ deleted: true, complaintId: req.params.id });
});

export default router;
