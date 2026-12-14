import express from "express";
import QRCode from "qrcode";
import { Announcement, Complaint, Department, Notification, Project, QrLocation, User } from "../models/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/analytics", async (_req, res) => {
  const complaints = await Complaint.find();
  const total = complaints.length;
  const resolved = complaints.filter((c) => ["Resolved", "Community Verified"].includes(c.status)).length;
  const pending = total - resolved;
  const pendingApprovals = await Complaint.find({
    "workerUpdateApproval.status": "Pending",
  })
    .populate("workerUpdateApproval.submittedBy", "name")
    .populate("assignedWorkerId", "name")
    .sort({ "workerUpdateApproval.submittedAt": -1 });

  const byCategory = {};
  const byLocality = {};
  for (const c of complaints) {
    byCategory[c.category] = (byCategory[c.category] || 0) + 1;
    byLocality[c.locality] = (byLocality[c.locality] || 0) + 1;
  }

  const workers = await User.find({ role: "worker" }).select("name email departmentId");
  const departments = await Department.find();

  res.json({
    summary: {
      total,
      resolved,
      pending,
      resolutionRate: total ? Math.round((resolved / total) * 100) : 0,
      pendingApprovals: pendingApprovals.length,
    },
    byCategory: Object.entries(byCategory).map(([name, count]) => ({ name, count })),
    byLocality: Object.entries(byLocality).map(([name, count]) => ({ name, count })),
    workers,
    departments,
    pendingApprovals,
  });
});

router.patch("/complaints/:id/approval", async (req, res) => {
  const { decision, adminRemarks } = req.body;
  if (!["Approved", "Disagreed"].includes(decision)) {
    return res.status(400).json({ error: "Decision must be Approved or Disagreed" });
  }

  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  if (complaint.workerUpdateApproval?.status !== "Pending") {
    return res.status(400).json({ error: "This update is not waiting for approval" });
  }

  const pending = complaint.workerUpdateApproval;
  complaint.workerUpdateApproval.status = decision;
  complaint.workerUpdateApproval.adminRemarks = adminRemarks || "";
  complaint.workerUpdateApproval.decidedBy = req.user._id;
  complaint.workerUpdateApproval.decidedAt = new Date();

  if (decision === "Approved") {
    complaint.status = pending.requestedStatus;
    if (pending.officerRemarks) complaint.officerRemarks = pending.officerRemarks;
    for (const photo of pending.afterPhotos || []) {
      if (!complaint.afterPhotos.includes(photo)) complaint.afterPhotos.push(photo);
    }
    if (pending.requestedStatus === "Resolved" && !complaint.resolvedAt) {
      complaint.resolvedAt = new Date();
    }
  }

  complaint.history.push({
    status: decision === "Approved" ? pending.requestedStatus : complaint.status,
    changedBy: req.user.name,
    note:
      decision === "Approved"
        ? `Worker update approved${adminRemarks ? `: ${adminRemarks}` : ""}`
        : `Worker update disagreed${adminRemarks ? `: ${adminRemarks}` : ""}`,
  });

  await complaint.save();
  await Notification.create({
    userId: complaint.userId,
    type: "approval",
    message:
      decision === "Approved"
        ? `Your complaint ${complaint.complaintCode} update was approved by the administrator.`
        : `The worker update for ${complaint.complaintCode} was disagreed by the administrator.`,
  });
  if (complaint.assignedWorkerId) {
    await Notification.create({
      userId: complaint.assignedWorkerId,
      type: "approval",
      message:
        decision === "Approved"
          ? `Your update for ${complaint.complaintCode} was approved.`
          : `Your update for ${complaint.complaintCode} was disagreed by the administrator.`,
    });
  }

  res.json({ complaint });
});

router.patch("/complaints/:id", async (req, res) => {
  const { status, priority, departmentId, assignedWorkerId, slaHours, officerRemarks } = req.body;
  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });

  if (status) complaint.status = status;
  if (priority) complaint.priority = priority;
  if (departmentId !== undefined) complaint.departmentId = departmentId || null;
  if (assignedWorkerId !== undefined) complaint.assignedWorkerId = assignedWorkerId || null;
  if (officerRemarks !== undefined) complaint.officerRemarks = officerRemarks;
  if (slaHours) complaint.dueAt = new Date(Date.now() + Number(slaHours) * 3600 * 1000);
  if (status === "Resolved" && !complaint.resolvedAt) complaint.resolvedAt = new Date();

  complaint.history.push({
    status: complaint.status,
    changedBy: req.user.name,
    note: officerRemarks || "Updated by Administrator",
  });
  await complaint.save();
  res.json({ complaint });
});

router.delete("/complaints/:id", async (req, res) => {
  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  if (!["Resolved", "Community Verified"].includes(complaint.status)) {
    return res.status(400).json({ error: "Only completed complaints can be deleted" });
  }

  await Complaint.findByIdAndDelete(req.params.id);
  res.json({ deleted: true, complaintId: req.params.id });
});

router.post("/qr", async (req, res) => {
  const { label, locality, lat, lng } = req.body;
  const code = `QR-${Date.now().toString().slice(-6)}`;
  const targetUrl = `http://localhost:5173/report?locality=${encodeURIComponent(locality)}&lat=${lat}&lng=${lng}&qr=${code}`;
  const qrDataUrl = await QRCode.toDataURL(targetUrl);
  const item = await QrLocation.create({ code, label, locality, lat, lng, qrDataUrl });
  res.status(201).json({ qr: item });
});

router.get("/qr", async (_req, res) => {
  res.json({ qrs: await QrLocation.find().sort({ createdAt: -1 }) });
});

router.post("/announcements", async (req, res) => {
  const item = await Announcement.create(req.body);
  res.status(201).json({ announcement: item });
});

router.post("/projects", async (req, res) => {
  const item = await Project.create(req.body);
  res.status(201).json({ project: item });
});

router.get("/export", async (_req, res) => {
  const complaints = await Complaint.find().sort({ createdAt: -1 });
  const header = "Code,Title,Category,Locality,Status,Priority,RegisteredAt\n";
  const rows = complaints
    .map((c) => `"${c.complaintCode}","${c.title.replace(/"/g, '""')}","${c.category}","${c.locality}","${c.status}","${c.priority}","${c.createdAt.toISOString()}"`)
    .join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=nagarloop_complaints.csv");
  res.send(header + rows);
});

export default router;
