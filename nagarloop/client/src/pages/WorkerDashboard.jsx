import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Upload } from "lucide-react";
import api from "../api/client";

export default function WorkerDashboard() {
  const [pending, setPending] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [remarks, setRemarks] = useState({});
  const [statusMap, setStatusMap] = useState({});
  const [files, setFiles] = useState({});

  const load = () => {
    api.get("/worker/tasks").then((res) => {
      setPending(res.data.pending || []);
      setCompleted(res.data.completed || []);
    });
  };
  useEffect(() => { load(); }, []);

  const updateTask = async (id) => {
    const fd = new FormData();
    fd.append("status", statusMap[id] || "Work in Progress");
    fd.append("officerRemarks", remarks[id] || "");
    if (files[id]) fd.append("afterPhoto", files[id]);
    await api.patch(`/worker/tasks/${id}`, fd);
    load();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <h2 className="text-2xl font-bold text-teal-700 dark:text-teal-400">Field Worker &amp; Department Officer Portal</h2>

      {/* Pending Tasks Section */}
      <section className="space-y-4">
        <h3 className="text-lg font-bold flex items-center gap-2 text-amber-600">
          <Clock size={20} /> Pending / Active Tasks ({pending.length})
        </h3>
        <div className="grid md:grid-cols-2 gap-4">
          {pending.map((t) => (
            <div key={t._id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-emerald-600">{t.complaintCode}</span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">{t.priority} &bull; {t.status}</span>
              </div>
              <h4 className="font-bold">{t.title}</h4>
              <p className="text-xs text-slate-500">{t.locality} &bull; Registered: {new Date(t.createdAt).toLocaleString()}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">{t.description}</p>

              {(t.beforePhotos?.length > 0 || t.afterPhotos?.length > 0 || t.workerUpdateApproval?.afterPhotos?.length > 0) && (
                <div className="grid grid-cols-2 gap-3">
                  {t.beforePhotos?.[0] && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Before</div>
                      <img src={t.beforePhotos[0]} alt="Before cleanup" className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                    </div>
                  )}
                  {(t.workerUpdateApproval?.afterPhotos?.[0] || t.afterPhotos?.[0]) && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">After / Proof</div>
                      <img
                        src={t.workerUpdateApproval?.afterPhotos?.[0] || t.afterPhotos[0]}
                        alt="After cleanup or worker proof"
                        className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  )}
                </div>
              )}

              {t.workerUpdateApproval?.status === "Pending" && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-300 text-xs text-amber-800 dark:text-amber-300">
                  <b>Awaiting administrator approval</b>
                  {" "}for update to <b>{t.workerUpdateApproval.requestedStatus}</b>.
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <select
                  value={statusMap[t._id] || t.status}
                  onChange={(e) => setStatusMap({ ...statusMap, [t._id]: e.target.value })}
                  disabled={t.workerUpdateApproval?.status === "Pending"}
                  className="w-full px-3 py-1.5 rounded-lg border text-sm dark:bg-slate-800 dark:border-slate-700"
                >
                  <option value="Assigned to Department">Assigned to Department</option>
                  <option value="Work in Progress">Work in Progress</option>
                  <option value="Resolved">Resolved</option>
                </select>
                <input
                  placeholder="Resolution remarks..."
                  value={remarks[t._id] || ""}
                  onChange={(e) => setRemarks({ ...remarks, [t._id]: e.target.value })}
                  disabled={t.workerUpdateApproval?.status === "Pending"}
                  className="w-full px-3 py-1.5 rounded-lg border text-sm dark:bg-slate-800 dark:border-slate-700"
                />
                <label className="flex items-center gap-2 text-xs text-slate-500 cursor-pointer">
                  <Upload size={14} /> Upload Proof Photo:
                  <input type="file" accept="image/*" disabled={t.workerUpdateApproval?.status === "Pending"} onChange={(e) => setFiles({ ...files, [t._id]: e.target.files[0] })} />
                </label>
                <button onClick={() => updateTask(t._id)} disabled={t.workerUpdateApproval?.status === "Pending"} className="w-full py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed">
                  {t.workerUpdateApproval?.status === "Pending" ? "Waiting for Approval" : "Submit for Approval"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Completed Tasks Section */}
      <section className="space-y-4">
        <h3 className="text-lg font-bold flex items-center gap-2 text-emerald-600">
          <CheckCircle2 size={20} /> Completed Tasks ({completed.length})
        </h3>
        <div className="grid md:grid-cols-2 gap-4">
          {completed.map((t) => (
            <div key={t._id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-emerald-600">{t.complaintCode}</span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">{t.status}</span>
              </div>
              <h4 className="font-bold">{t.title}</h4>
              <p className="text-xs text-slate-500">{t.locality} &bull; Resolved: {t.resolvedAt ? new Date(t.resolvedAt).toLocaleString() : "—"}</p>
              {t.officerRemarks && <p className="text-xs text-slate-600 dark:text-slate-400">Remarks: {t.officerRemarks}</p>}
              {(t.beforePhotos?.length > 0 || t.afterPhotos?.length > 0) && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  {t.beforePhotos?.[0] && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Before</div>
                      <img src={t.beforePhotos[0]} alt="Before cleanup" className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                    </div>
                  )}
                  {t.afterPhotos?.[0] && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">After / Proof</div>
                      <img src={t.afterPhotos[0]} alt="After cleanup" className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
