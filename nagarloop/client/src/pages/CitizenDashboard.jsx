import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import L from "leaflet";
import { Award, Bell, Trash2 } from "lucide-react";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function CitizenDashboard() {
  const { user } = useAuth();
  const [complaints, setComplaints] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);

  useEffect(() => {
    api.get("/complaints/mine").then((res) => setComplaints(res.data.complaints || []));
    api.get("/public/notifications").then((res) => setNotifications(res.data.notifications || []));
  }, []);

  useEffect(() => {
    const map = L.map(mapContainerRef.current).setView([12.9716, 77.5946], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/complaints").then((res) => {
      if (active) setCityComplaints(res.data.complaints || []);
    });
    return () => { active = false; };
  }, []);

  const deleteCompletedComplaint = async (complaint) => {
    if (!window.confirm(`Delete completed complaint ${complaint.complaintCode}? This cannot be undone.`)) return;
    await api.delete(`/complaints/${complaint._id}`);
    setComplaints((items) => items.filter((item) => item._id !== complaint._id));
  };

  const [cityComplaints, setCityComplaints] = useState([]);

  useEffect(() => {
    if (!markerLayerRef.current) return;
    markerLayerRef.current.clearLayers();
    cityComplaints.forEach((complaint) => {
      if (typeof complaint.location?.lat !== "number" || typeof complaint.location?.lng !== "number") return;
      const marker = L.circleMarker([complaint.location.lat, complaint.location.lng], {
        radius: 8,
        fillColor: "#dc2626",
        color: "#fff",
        weight: 2,
        fillOpacity: 0.9,
      });
      const popup = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = complaint.complaintCode;
      const status = document.createElement("div");
      status.textContent = complaint.status;
      const link = document.createElement("a");
      link.href = `/track/${encodeURIComponent(complaint._id)}`;
      link.textContent = "View issue";
      link.className = "text-emerald-700 font-semibold";
      popup.append(label, status, link);
      marker.bindPopup(popup).addTo(markerLayerRef.current);
    });
  }, [cityComplaints]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <section className="relative h-52 sm:h-64 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
        <img
          src="/citizen-dashboard-skyline.png"
          alt="Bengaluru skyline"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/70 via-slate-900/30 to-transparent" />
        <div className="relative h-full flex items-end p-6 sm:p-8">
          <div className="text-white">
            <h2 className="text-2xl sm:text-3xl font-bold">“A cleaner city begins with every small act.”</h2>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap justify-between items-center gap-4 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Welcome, {user?.name}</h2>
          <p className="text-sm text-slate-500">Locality: {user?.locality} &bull; Contribution Points: <b className="text-emerald-600">{user?.points || 0}</b></p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user?.badges?.map((b) => (
            <span key={b} className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
              <Award size={14} /> {b}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-8">
        <section className="space-y-3">
          <h3 className="font-bold text-lg">My Submitted Complaints</h3>
          {complaints.map((c) => (
            <div key={c._id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <div className="text-xs font-bold text-emerald-600">{c.complaintCode}</div>
                  <div className="font-semibold">{c.title}</div>
                  <div className="text-xs text-slate-500">{c.status} &bull; {new Date(c.createdAt).toLocaleDateString()}</div>
                </div>
                <div className="shrink-0 flex gap-2">
                  <Link to={`/track/${c._id}`} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold">Track</Link>
                  {["Resolved", "Community Verified"].includes(c.status) && (
                    <button
                      type="button"
                      onClick={() => deleteCompletedComplaint(c)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  )}
                </div>
              </div>
              {(c.beforePhotos?.length > 0 || c.afterPhotos?.length > 0) && (
                <div className="grid grid-cols-2 gap-3">
                  {c.beforePhotos?.[0] && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Before</div>
                      <img src={c.beforePhotos[0]} alt="Before cleanup" className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                    </div>
                  )}
                  {c.afterPhotos?.[0] && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">After</div>
                      <img src={c.afterPhotos[0]} alt="After cleanup" className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </section>

        <section className="space-y-3">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="font-bold text-lg">Issues Across the City</h3>
              <p className="text-sm text-slate-500">Red markers show reported issues. Select a marker to view its details.</p>
            </div>
            <div ref={mapContainerRef} className="h-[360px] w-full rounded-xl border border-slate-200 dark:border-slate-700" />
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="font-bold text-lg flex items-center gap-2"><Bell size={18} /> Notifications</h3>
          <div className="space-y-2">
            {notifications.map((n) => (
              <div key={n._id} className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                {n.message}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
