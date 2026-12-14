import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { CheckCircle2, Download, QrCode, Trash2, XCircle } from "lucide-react";
import api from "../api/client";

export default function AdminDashboard() {
  const [analytics, setAnalytics] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [tab, setTab] = useState("pending");
  const [qrs, setQrs] = useState([]);
  const [qrLabel, setQrLabel] = useState("");
  const [qrLocality, setQrLocality] = useState("Indiranagar");
  const [approvalRemarks, setApprovalRemarks] = useState({});

  const load = () => {
    api.get("/admin/analytics").then((res) => setAnalytics(res.data));
    api.get("/complaints").then((res) => setComplaints(res.data.complaints || []));
    api.get("/admin/qr").then((res) => setQrs(res.data.qrs || []));
  };
  useEffect(() => { load(); }, []);

  const updateComplaint = async (id, patch) => {
    await api.patch(`/admin/complaints/${id}`, patch);
    load();
  };

  const generateQr = async (e) => {
    e.preventDefault();
    await api.post("/admin/qr", { label: qrLabel, locality: qrLocality, lat: 12.9784, lng: 77.6408 });
    setQrLabel("");
    load();
  };

  const decideApproval = async (id, decision) => {
    await api.patch(`/admin/complaints/${id}/approval`, {
      decision,
      adminRemarks: approvalRemarks[id] || "",
    });
    load();
  };

  const deleteCompletedComplaint = async (complaint) => {
    if (!window.confirm(`Delete completed complaint ${complaint.complaintCode}? This cannot be undone.`)) return;
    await api.delete(`/admin/complaints/${complaint._id}`);
    load();
  };

  const pendingList = complaints.filter((c) => !["Resolved", "Community Verified"].includes(c.status));
  const completedList = complaints.filter((c) => ["Resolved", "Community Verified"].includes(c.status));
  const shown = tab === "pending" ? pendingList : completedList;

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">Administrator Portal</h2>
        <a href="/api/admin/export" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
          <Download size={16} /> Export CSV
        </a>
      </div>

      {analytics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Total Complaints", value: analytics.summary.total },
            { label: "Pending", value: analytics.summary.pending },
            { label: "Resolved", value: analytics.summary.resolved },
            { label: "Resolution Rate", value: `${analytics.summary.resolutionRate}%` },
            { label: "Pending Approvals", value: analytics.summary.pendingApprovals || 0 },
          ].map((k) => (
            <div key={k.label} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{k.label}</div>
              <div className="text-2xl font-extrabold text-emerald-600 mt-1">{k.value}</div>
            </div>
          ))}
        </div>
      )}

      {analytics?.pendingApprovals?.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-bold text-amber-600">
            Worker Updates Waiting for Approval ({analytics.pendingApprovals.length})
          </h3>
          <div className="grid md:grid-cols-2 gap-4">
            {analytics.pendingApprovals.map((c) => (
              <div key={c._id} className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-900/10 border border-amber-300 space-y-3">
                <div className="flex justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-emerald-600">{c.complaintCode}</div>
                    <div className="font-bold">{c.title}</div>
                  </div>
                  <span className="text-xs px-2 py-1 rounded-full bg-amber-200 text-amber-900 h-fit">
                    {c.workerUpdateApproval.requestedStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Worker: {c.workerUpdateApproval.submittedBy?.name || c.assignedWorkerId?.name || "Field Worker"}
                  {" "}&bull; Submitted: {c.workerUpdateApproval.submittedAt ? new Date(c.workerUpdateApproval.submittedAt).toLocaleString() : "-"}
                </p>
                {c.workerUpdateApproval.officerRemarks && (
                  <p className="text-sm"><b>Remarks:</b> {c.workerUpdateApproval.officerRemarks}</p>
                )}
                {c.workerUpdateApproval.afterPhotos?.[0] && (
                  <img src={c.workerUpdateApproval.afterPhotos[0]} alt="Submitted proof" className="h-36 w-full object-cover rounded-xl border" />
                )}
                <textarea
                  rows={2}
                  placeholder="Approval or disagreement remarks..."
                  value={approvalRemarks[c._id] || ""}
                  onChange={(e) => setApprovalRemarks({ ...approvalRemarks, [c._id]: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border text-sm dark:bg-slate-800 dark:border-slate-700"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => decideApproval(c._id, "Approved")} className="inline-flex justify-center items-center gap-1.5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">
                    <CheckCircle2 size={16} /> Approve
                  </button>
                  <button onClick={() => decideApproval(c._id, "Disagreed")} className="inline-flex justify-center items-center gap-1.5 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold">
                    <XCircle size={16} /> Disagree
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {analytics && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 h-72">
            <h3 className="font-bold text-sm mb-3">Complaints by Locality</h3>
            <ResponsiveContainer width="100%" height="85%">
              <BarChart data={analytics.byLocality}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="count" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="font-bold text-sm flex items-center gap-2"><QrCode size={16} /> QR Code Civic Reporting Generator</h3>
            <form onSubmit={generateQr} className="flex gap-2">
              <input placeholder="Location label (e.g. Metro Gate 2)" value={qrLabel} onChange={(e) => setQrLabel(e.target.value)} required className="flex-1 px-3 py-1.5 rounded-lg border text-sm dark:bg-slate-800 dark:border-slate-700" />
              <select value={qrLocality} onChange={(e) => setQrLocality(e.target.value)} className="px-2 py-1.5 rounded-lg border text-sm dark:bg-slate-800 dark:border-slate-700">
                {["Indiranagar", "Koramangala", "Jayanagar", "Whitefield", "HSR Layout"].map((l) => <option key={l}>{l}</option>)}
              </select>
              <button className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm">Generate</button>
            </form>
            <div className="flex gap-3 overflow-x-auto pt-2">
              {qrs.map((q) => (
                <div key={q._id} className="p-2 border rounded-xl text-center shrink-0">
                  <img src={q.qrDataUrl} alt={q.label} className="w-20 h-20 mx-auto" />
                  <div className="text-[11px] font-semibold mt-1">{q.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pending vs Completed Tabs */}
      <div className="space-y-4">
        <div className="flex gap-2">
          <button onClick={() => setTab("pending")} className={`px-4 py-2 rounded-xl text-sm font-semibold ${tab === "pending" ? "bg-amber-500 text-white" : "bg-white dark:bg-slate-900 border"}`}>
            Pending / Active ({pendingList.length})
          </button>
          <button onClick={() => setTab("completed")} className={`px-4 py-2 rounded-xl text-sm font-semibold ${tab === "completed" ? "bg-emerald-600 text-white" : "bg-white dark:bg-slate-900 border"}`}>
            Completed ({completedList.length})
          </button>
        </div>

        <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase">
              <tr>
                <th className="p-3">Code</th>
                <th className="p-3">Title &amp; Locality</th>
                <th className="p-3">Priority</th>
                <th className="p-3">Status</th>
                <th className="p-3">Assign Worker</th>
                {tab === "completed" && <th className="p-3">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {shown.map((c) => (
                <tr key={c._id}>
                  <td className="p-3 font-bold text-emerald-600">{c.complaintCode}</td>
                  <td className="p-3">
                    <div className="font-semibold">{c.title}</div>
                    <div className="text-xs text-slate-500">{c.locality} &bull; {new Date(c.createdAt).toLocaleDateString()}</div>
                  </td>
                  <td className="p-3">
                    <select value={c.priority} onChange={(e) => updateComplaint(c._id, { priority: e.target.value })} className="px-2 py-1 rounded border text-xs dark:bg-slate-800">
                      {["Low", "Medium", "High", "Critical"].map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </td>
                  <td className="p-3">
                    <select value={c.status} onChange={(e) => updateComplaint(c._id, { status: e.target.value })} className="px-2 py-1 rounded border text-xs dark:bg-slate-800">
                      {["Submitted", "Under Review", "Assigned to Department", "Work in Progress", "Resolved", "Community Verified"].map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td className="p-3">
                    <select value={c.assignedWorkerId?._id || c.assignedWorkerId || ""} onChange={(e) => updateComplaint(c._id, { assignedWorkerId: e.target.value })} className="px-2 py-1 rounded border text-xs dark:bg-slate-800">
                      <option value="">Unassigned</option>
                      {analytics?.workers?.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
                    </select>
                  </td>
                  {tab === "completed" && (
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => deleteCompletedComplaint(c)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
