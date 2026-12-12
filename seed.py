from datetime import timedelta
from models import (
    Category,
    Complaint,
    Notification,
    StatusHistory,
    Upvote,
    User,
    Ward,
    db,
    utcnow,
)


def seed_database():
    ward_names = [
        "Indiranagar",
        "Koramangala",
        "Jayanagar",
        "Whitefield",
        "Malleshwaram",
        "HSR Layout",
        "Rajajinagar",
        "BTM Layout",
        "Yelahanka",
        "Hebbal",
        "Hennur",
        "Kalyan Nagar",
        "Banaswadi",
        "RT Nagar",
        "Vijayanagar",
        "Basavanagudi",
        "Banashankari",
        "JP Nagar",
        "Electronic City",
        "Bommanahalli",
        "Marathahalli",
        "Bellandur",
        "Sarjapur Road",
        "Kengeri",
        "Nagarbhavi",
        "Peenya",
        "Yeshwanthpur",
        "Dasarahalli",
        "KR Puram",
        "CV Raman Nagar",
        "Shivajinagar",
        "Frazer Town",
        "Richmond Town",
        "Domlur",
        "Ulsoor",
        "Begur",
        "Arekere",
        "Uttarahalli",
        "Thanisandra",
    ]
    for name in ward_names:
        if not Ward.query.filter_by(name=name).first():
            db.session.add(Ward(name=name))

    category_names = [
        "Overflowing bin",
        "Illegal dumping",
        "Missed pickup",
        "Dead animal",
        "Broken road or pothole",
        "Damaged footpath",
        "Streetlight not working",
        "Streetlight pole damaged",
        "Water leakage",
        "Drainage overflow",
        "Blocked drain",
        "Open manhole",
        "Garbage burning",
        "Stray animal",
        "Traffic signal problem",
        "Fallen tree",
        "Public toilet issue",
        "Other",
    ]
    for name in category_names:
        if not Category.query.filter_by(name=name).first():
            db.session.add(Category(name=name))
    db.session.flush()

    if User.query.first() is not None:
        admin = User.query.filter_by(role="admin").first()
        citizen = User.query.filter_by(role="citizen").first()
        worker1 = User.query.filter_by(role="worker").first()
        worker2 = (
            User.query.filter_by(role="worker")
            .filter(User.id != worker1.id)
            .first()
            if worker1
            else None
        )
        wards = Ward.query.order_by(Ward.id.asc()).all()

        extra_issues = [
            ("Broken road near CMH Road junction", "Broken road or pothole", 0, "In Progress", worker1, "Large pothole causing two-wheeler skids."),
            ("Streetlight failure on 80 Feet Road", "Streetlight not working", 1, "Pending", None, "Three consecutive streetlights are not working after sunset."),
            ("Dangling streetlight wire", "Streetlight pole damaged", 2, "Assigned", worker2, "Damaged pole and exposed wiring reported near the school."),
            ("Major water leakage near Jayanagar 4th Block", "Water leakage", 2, "In Progress", worker2, "Clean water is leaking continuously onto the road."),
            ("Drain overflow during light rain", "Drainage overflow", 5, "Pending", None, "Stormwater and sewage are overflowing onto the footpath."),
            ("Open manhole near Agara Lake", "Open manhole", 5, "Assigned", worker1, "Manhole cover is missing and pedestrians are at risk."),
            ("Garbage being burned near residential lane", "Garbage burning", 3, "Pending", None, "Smoke and burning plastic are affecting nearby residents."),
            ("Blocked drain before the main market", "Blocked drain", 7, "In Progress", worker1, "Market waste has completely blocked the roadside drain."),
            ("Cracked footpath obstructing wheelchair access", "Damaged footpath", 4, "Assigned", worker2, "Broken tiles and uneven slabs make the footpath unsafe."),
            ("Traffic signal stuck at red", "Traffic signal problem", 6, "Resolved", worker1, "Signal timing has now been restored."),
            ("Fallen tree blocking a lane", "Fallen tree", 1, "Resolved", worker2, "The fallen branch was cleared from the road."),
            ("Public toilet unusable due to blockage", "Public toilet issue", 7, "Pending", None, "No water supply and severe blockage in the public toilet."),
        ]

        if citizen and wards:
            now = utcnow()
            for idx, (title, category_name, ward_index, status, assigned_worker, description) in enumerate(extra_issues, start=1):
                code = f"CC-2026-{1000 + idx:04d}"
                if Complaint.query.filter_by(complaint_code=code).first():
                    continue
                category = Category.query.filter_by(name=category_name).first()
                ward = wards[min(ward_index, len(wards) - 1)]
                resolved_at = now - timedelta(days=1) if status == "Resolved" else None
                complaint = Complaint(
                    complaint_code=code,
                    user_id=citizen.id,
                    category_id=category.id,
                    ward_id=ward.id,
                    description=f"{title}. {description}",
                    latitude=ward_index * 0.006 + 12.9100,
                    longitude=ward_index * 0.006 + 77.5800,
                    status=status,
                    assigned_to=assigned_worker.id if assigned_worker else None,
                    resolved_at=resolved_at,
                    created_at=now - timedelta(days=(idx % 5)),
                )
                db.session.add(complaint)
                db.session.flush()
                db.session.add(StatusHistory(
                    complaint_id=complaint.id,
                    status="Pending",
                    changed_by=citizen.id,
                    timestamp=complaint.created_at,
                ))
                if status in ("Assigned", "In Progress", "Resolved"):
                    db.session.add(StatusHistory(
                        complaint_id=complaint.id,
                        status="Assigned",
                        changed_by=admin.id if admin else citizen.id,
                        timestamp=complaint.created_at + timedelta(hours=4),
                    ))
                if status in ("In Progress", "Resolved"):
                    db.session.add(StatusHistory(
                        complaint_id=complaint.id,
                        status="In Progress",
                        changed_by=assigned_worker.id if assigned_worker else (admin.id if admin else citizen.id),
                        timestamp=complaint.created_at + timedelta(hours=8),
                    ))
                if status == "Resolved":
                    db.session.add(StatusHistory(
                        complaint_id=complaint.id,
                        status="Resolved",
                        changed_by=assigned_worker.id if assigned_worker else (admin.id if admin else citizen.id),
                        timestamp=resolved_at,
                    ))
                complaint.refresh_priority()
            db.session.commit()
        return

    # 1. Users: 1 admin, 2 workers, 1 sample citizen
    admin = User(
        name="BBMP Municipal Officer",
        email="admin@cleancity.in",
        phone="9845000001",
        role="admin",
    )
    admin.set_password("admin123")

    worker1 = User(
        name="Ramesh Kumar",
        email="ramesh@cleancity.in",
        phone="9845000002",
        role="worker",
    )
    worker1.set_password("worker123")

    worker2 = User(
        name="Lakshmi Devi",
        email="lakshmi@cleancity.in",
        phone="9845000003",
        role="worker",
    )
    worker2.set_password("worker123")

    citizen = User(
        name="Aarav Sharma",
        email="citizen@cleancity.in",
        phone="9845000004",
        role="citizen",
    )
    citizen.set_password("citizen123")

    db.session.add_all([admin, worker1, worker2, citizen])
    db.session.flush()

    # 2. Bengaluru ward and locality options
    wards = Ward.query.order_by(Ward.id.asc()).all()
    db.session.flush()

    # 3. 5 Categories
    categories = Category.query.order_by(Category.id.asc()).all()
    db.session.flush()

    # 4. 15 Sample Complaints with realistic Bengaluru coordinates
    now = utcnow()
    sample_data = [
        (0, 0, "Overflowing community bin near 100 Feet Road signal.", 12.9784, 77.6408, "Pending", None, 6, 4),
        (1, 1, "Construction debris and plastic waste dumped on 80 Feet Road.", 12.9352, 77.6245, "Assigned", worker1.id, 4, 2),
        (2, 2, "Door-to-door garbage van missed 4th Block cross street.", 12.9250, 77.5938, "In Progress", worker2.id, 3, 1),
        (3, 0, "Overflowing bin outside ITPL main gate bus stop.", 12.9855, 77.7366, "Resolved", worker1.id, 10, 8),
        (4, 3, "Dead stray dog near 8th Cross park entrance, needs urgent removal.", 13.0031, 77.5643, "Pending", None, 5, 0),
        (5, 1, "Illegal dumping of household waste in vacant plot, Sector 2.", 12.9121, 77.6446, "In Progress", worker2.id, 2, 1),
        (6, 2, "Missed dry waste collection for two consecutive days.", 12.9982, 77.5530, "Resolved", worker1.id, 12, 10),
        (7, 4, "Broken garbage bin lid causing foul smell near lake road.", 12.9166, 77.6101, "Pending", None, 1, 0),
        (0, 1, "Pile of mixed waste dumped behind Metro station.", 12.9789, 77.6382, "Assigned", worker1.id, 3, 2),
        (1, 0, "Smart bin sensor full, waste spilling onto footpath.", 12.9345, 77.6192, "Resolved", worker2.id, 15, 13),
        (5, 1, "Repeat illegal dumping near Agara Lake walking track.", 12.9180, 77.6412, "Pending", None, 4, 3),
        (2, 0, "Market waste overflowing near Jayanagar shopping complex.", 12.9295, 77.5835, "In Progress", worker1.id, 2, 1),
        (3, 2, "Apartment lane missed morning wet waste pickup.", 12.9698, 77.7499, "Resolved", worker2.id, 20, 18),
        (4, 4, "Drainage silt and garbage left on roadside after cleaning.", 13.0068, 77.5690, "Assigned", worker2.id, 1, 0),
        (7, 0, "Overflowing bin near Udupi Garden signal.", 12.9152, 77.6090, "Resolved", worker1.id, 8, 6),
        (0, 4, "Large pothole near CMH Road junction damaging two-wheelers.", 12.9781, 77.6406, "In Progress", worker1.id, 3, 0),
        (1, 6, "Three streetlights have not worked on 80 Feet Road for a week.", 12.9348, 77.6239, "Pending", None, 2, 0),
        (2, 7, "Streetlight pole is damaged and wires are hanging low.", 12.9246, 77.5942, "Assigned", worker2.id, 2, 0),
        (4, 8, "Continuous clean water leakage near Malleshwaram 8th Cross.", 13.0041, 77.5662, "In Progress", worker2.id, 2, 0),
        (5, 9, "Drainage overflow is flooding the footpath during rain.", 12.9117, 77.6451, "Pending", None, 1, 0),
        (5, 10, "Drain is completely blocked near Agara Lake walking track.", 12.9184, 77.6418, "Assigned", worker1.id, 3, 0),
        (5, 11, "Open manhole is dangerous for pedestrians and vehicles.", 12.9201, 77.6405, "Pending", None, 1, 0),
        (3, 12, "Garbage and plastic waste are being burned at night.", 12.9848, 77.7382, "In Progress", worker1.id, 2, 0),
        (7, 14, "Traffic signal remains red and is blocking the junction.", 12.9154, 77.6094, "Resolved", worker2.id, 5, 4),
        (1, 15, "Fallen tree branch is blocking one side of 80 Feet Road.", 12.9342, 77.6218, "Resolved", worker1.id, 4, 3),
        (6, 16, "Public toilet has no water and the drain is blocked.", 12.9975, 77.5524, "Pending", None, 1, 0),
        (7, 13, "Stray cattle are blocking traffic near the residential junction.", 12.9161, 77.6108, "Assigned", worker2.id, 2, 0),
    ]

    for idx, (w_idx, c_idx, desc, lat, lng, status, assigned_id, days_ago, resolved_days_ago) in enumerate(
        sample_data, start=1
    ):
        created_at = now - timedelta(days=days_ago)
        resolved_at = (now - timedelta(days=resolved_days_ago)) if status == "Resolved" else None
        complaint = Complaint(
            complaint_code=f"CC-2026-{idx:04d}",
            user_id=citizen.id,
            category_id=categories[c_idx].id,
            ward_id=wards[w_idx].id,
            description=desc,
            latitude=lat,
            longitude=lng,
            status=status,
            assigned_to=assigned_id,
            rating=5 if status == "Resolved" else None,
            admin_remarks="Cleanup completed and area sanitized." if status == "Resolved" else None,
            created_at=created_at,
            resolved_at=resolved_at,
        )
        db.session.add(complaint)
        db.session.flush()

        # Status history
        db.session.add(
            StatusHistory(
                complaint_id=complaint.id,
                status="Pending",
                changed_by=citizen.id,
                timestamp=created_at,
            )
        )
        if status in ("Assigned", "In Progress", "Resolved"):
            db.session.add(
                StatusHistory(
                    complaint_id=complaint.id,
                    status="Assigned",
                    changed_by=admin.id,
                    timestamp=created_at + timedelta(hours=4),
                )
            )
        if status in ("In Progress", "Resolved"):
            db.session.add(
                StatusHistory(
                    complaint_id=complaint.id,
                    status="In Progress",
                    changed_by=assigned_id or admin.id,
                    timestamp=created_at + timedelta(hours=10),
                )
            )
        if status == "Resolved":
            db.session.add(
                StatusHistory(
                    complaint_id=complaint.id,
                    status="Resolved",
                    changed_by=assigned_id or admin.id,
                    timestamp=resolved_at,
                )
            )

        # Add upvotes on first complaint to demonstrate High priority
        if idx == 1:
            for u in (citizen, worker1, worker2, admin):
                db.session.add(Upvote(complaint_id=complaint.id, user_id=u.id))

        complaint.refresh_priority()

    db.session.add(
        Notification(
            user_id=citizen.id,
            message="Welcome to CivPulse! Your complaint CC-2026-0004 has been Resolved.",
            is_read=False,
        )
    )
    db.session.commit()
