import csv
import io
import os
import uuid
from datetime import datetime, timedelta
from functools import wraps

from flask import (
    Flask,
    Response,
    abort,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    url_for,
)
from flask_login import (
    LoginManager,
    current_user,
    login_required,
    login_user,
    logout_user,
)
from sqlalchemy import func, text
from werkzeug.utils import secure_filename

from config import Config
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
from seed import seed_database

app = Flask(__name__)
app.config.from_object(Config)

os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

db.init_app(app)
login_manager = LoginManager(app)
login_manager.login_view = "login"
login_manager.login_message_category = "warning"


@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))


def role_required(*roles):
    def decorator(f):
        @wraps(f)
        @login_required
        def wrapped(*args, **kwargs):
            if current_user.role not in roles:
                abort(403)
            return f(*args, **kwargs)

        return wrapped

    return decorator


def allowed_file(filename: str) -> bool:
    return (
        "." in filename
        and filename.rsplit(".", 1)[1].lower() in app.config["ALLOWED_EXTENSIONS"]
    )


def save_uploaded_image(file_storage) -> str | None:
    if not file_storage or not file_storage.filename:
        return None
    if not allowed_file(file_storage.filename):
        raise ValueError("Only JPG and PNG images are allowed.")
    ext = secure_filename(file_storage.filename).rsplit(".", 1)[1].lower()
    unique_name = f"{uuid.uuid4().hex}.{ext}"
    dest = os.path.join(app.config["UPLOAD_FOLDER"], unique_name)
    file_storage.save(dest)
    return f"uploads/{unique_name}"


def generate_complaint_code() -> str:
    year = utcnow().year
    last = Complaint.query.order_by(Complaint.id.desc()).first()
    next_num = (last.id + 1) if last else 1
    return f"CC-{year}-{next_num:04d}"


def add_notification(user_id: int, message: str) -> None:
    db.session.add(Notification(user_id=user_id, message=message))


@app.context_processor
def inject_globals():
    unread_count = 0
    if current_user.is_authenticated:
        unread_count = Notification.query.filter_by(
            user_id=current_user.id, is_read=False
        ).count()
    return {"unread_notifications": unread_count}


# -------------------- PUBLIC & AUTH ROUTES --------------------


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/register", methods=["GET", "POST"])
def register():
    if current_user.is_authenticated:
        return redirect(url_for("index"))
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        phone = request.form.get("phone", "").strip()
        password = request.form.get("password", "")

        if not all([name, email, phone, password]):
            flash("All fields are required.", "danger")
            return render_template("auth/register.html")
        if len(password) < 6:
            flash("Password must be at least 6 characters.", "danger")
            return render_template("auth/register.html")
        if User.query.filter_by(email=email).first():
            flash("Email is already registered.", "danger")
            return render_template("auth/register.html")

        user = User(name=name, email=email, phone=phone, role="citizen")
        user.set_password(password)
        db.session.add(user)
        db.session.commit()
        login_user(user)
        flash("Registration successful! Welcome to CivPulse.", "success")
        return redirect(url_for("my_complaints"))
    return render_template("auth/register.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if current_user.is_authenticated:
        return redirect(url_for("index"))
    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        user = User.query.filter_by(email=email).first()
        if not user or not user.check_password(password):
            flash("Invalid email or password.", "danger")
            return render_template("auth/login.html")
        login_user(user)
        flash(f"Welcome back, {user.name}!", "success")
        if user.role == "admin":
            return redirect(url_for("admin_dashboard"))
        if user.role == "worker":
            return redirect(url_for("worker_dashboard"))
        return redirect(url_for("my_complaints"))
    return render_template("auth/login.html")


@app.route("/logout")
@login_required
def logout():
    logout_user()
    flash("You have been logged out.", "info")
    return redirect(url_for("index"))


@app.route("/map")
def public_map():
    complaints = Complaint.query.order_by(Complaint.created_at.desc()).all()
    return render_template("public_map.html", complaints=complaints)


@app.route("/awareness")
def awareness():
    return render_template("awareness.html")


# -------------------- CITIZEN ROUTES --------------------


@app.route("/report", methods=["GET", "POST"])
@login_required
def report_garbage():
    wards = Ward.query.order_by(Ward.name.asc()).all()
    categories = Category.query.order_by(Category.name.asc()).all()
    if request.method == "POST":
        category_id = request.form.get("category_id", type=int)
        ward_id = request.form.get("ward_id", type=int)
        description = request.form.get("description", "").strip()
        latitude = request.form.get("latitude", type=float)
        longitude = request.form.get("longitude", type=float)
        photo = request.files.get("photo")

        if not all([category_id, ward_id, description]) or latitude is None or longitude is None:
            flash("Please fill in all required fields and set the map location.", "danger")
            return render_template("citizen/report.html", wards=wards, categories=categories)

        try:
            photo_path = save_uploaded_image(photo)
        except ValueError as exc:
            flash(str(exc), "danger")
            return render_template("citizen/report.html", wards=wards, categories=categories)

        complaint = Complaint(
            complaint_code=generate_complaint_code(),
            user_id=current_user.id,
            category_id=category_id,
            ward_id=ward_id,
            description=description,
            latitude=latitude,
            longitude=longitude,
            photo_path=photo_path,
            status="Pending",
            due_at=utcnow() + timedelta(hours=72),
        )
        db.session.add(complaint)
        db.session.flush()
        db.session.add(
            StatusHistory(
                complaint_id=complaint.id,
                status="Pending",
                changed_by=current_user.id,
            )
        )
        add_notification(
            current_user.id,
            f"Complaint {complaint.complaint_code} submitted and is Pending review.",
        )
        db.session.commit()
        flash(f"Complaint {complaint.complaint_code} submitted successfully!", "success")
        return redirect(url_for("complaint_detail", complaint_id=complaint.id))

    return render_template("citizen/report.html", wards=wards, categories=categories)


@app.route("/my-complaints")
@login_required
def my_complaints():
    complaints = (
        Complaint.query.filter_by(user_id=current_user.id)
        .order_by(Complaint.created_at.desc())
        .all()
    )
    map_complaints = Complaint.query.order_by(Complaint.created_at.desc()).all()
    return render_template(
        "citizen/my_complaints.html",
        complaints=complaints,
        map_complaints=map_complaints,
    )


@app.route("/complaints/<int:complaint_id>/delete", methods=["POST"])
@login_required
def delete_completed_complaint(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    if current_user.role != "citizen" or complaint.user_id != current_user.id:
        abort(403)
    if complaint.status != "Resolved":
        flash("Only completed complaints can be deleted.", "warning")
        return redirect(url_for("my_complaints"))

    complaint_code = complaint.complaint_code
    for photo_path in (
        complaint.photo_path,
        complaint.after_photo_path,
        complaint.pending_after_photo_path,
    ):
        if photo_path:
            absolute_path = os.path.join(app.static_folder, photo_path)
            if os.path.isfile(absolute_path):
                os.remove(absolute_path)

    db.session.delete(complaint)
    db.session.commit()
    flash(f"Completed complaint {complaint_code} was deleted.", "success")
    return redirect(url_for("my_complaints"))


@app.route("/complaints/<int:complaint_id>")
def complaint_detail(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    user_upvoted = False
    if current_user.is_authenticated:
        user_upvoted = (
            Upvote.query.filter_by(
                complaint_id=complaint.id, user_id=current_user.id
            ).first()
            is not None
        )
    return render_template(
        "citizen/complaint_detail.html",
        complaint=complaint,
        user_upvoted=user_upvoted,
    )


@app.route("/complaints/<int:complaint_id>/upvote", methods=["POST"])
@login_required
def toggle_upvote(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    existing = Upvote.query.filter_by(
        complaint_id=complaint.id, user_id=current_user.id
    ).first()
    if existing:
        flash("You have already upvoted this complaint.", "info")
    else:
        db.session.add(Upvote(complaint_id=complaint.id, user_id=current_user.id))
        db.session.flush()
        complaint.refresh_priority()
        db.session.commit()
        flash("Upvoted! Thank you for highlighting this issue.", "success")
    return redirect(url_for("complaint_detail", complaint_id=complaint.id))


@app.route("/complaints/<int:complaint_id>/rate", methods=["POST"])
@login_required
def rate_complaint(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    if complaint.user_id != current_user.id:
        abort(403)
    if complaint.status != "Resolved":
        flash("You can only rate resolved complaints.", "warning")
        return redirect(url_for("complaint_detail", complaint_id=complaint.id))

    rating = request.form.get("rating", type=int)
    if not rating or rating < 1 or rating > 5:
        flash("Please select a valid rating between 1 and 5.", "danger")
        return redirect(url_for("complaint_detail", complaint_id=complaint.id))

    complaint.rating = rating
    db.session.commit()
    flash("Thank you for rating the cleanup!", "success")
    return redirect(url_for("complaint_detail", complaint_id=complaint.id))


@app.route("/complaints/<int:complaint_id>/reopen", methods=["POST"])
@login_required
def reopen_complaint(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    if complaint.user_id != current_user.id:
        abort(403)
    complaint.status = "Pending"
    complaint.resolved_at = None
    complaint.rating = None
    complaint.refresh_priority()
    db.session.add(
        StatusHistory(
            complaint_id=complaint.id,
            status="Pending",
            changed_by=current_user.id,
        )
    )
    add_notification(
        complaint.user_id,
        f"Complaint {complaint.complaint_code} was reopened.",
    )
    db.session.commit()
    flash("Complaint reopened for re-inspection.", "warning")
    return redirect(url_for("complaint_detail", complaint_id=complaint.id))


@app.route("/notifications")
@login_required
def notifications():
    items = (
        Notification.query.filter_by(user_id=current_user.id)
        .order_by(Notification.created_at.desc())
        .all()
    )
    for item in items:
        item.is_read = True
    db.session.commit()
    return render_template("citizen/notifications.html", notifications=items)


# -------------------- ADMIN ROUTES --------------------


@app.route("/admin/dashboard")
@role_required("admin")
def admin_dashboard():
    all_complaints = Complaint.query.all()
    pending_approvals = [
        c for c in all_complaints if c.worker_update_status == "Pending"
    ]
    total = len(all_complaints)
    pending = sum(1 for c in all_complaints if c.status == "Pending")
    in_progress = sum(1 for c in all_complaints if c.status in ("Assigned", "In Progress"))
    resolved_list = [c for c in all_complaints if c.status == "Resolved" and c.resolved_at]
    resolved = len(resolved_list)

    avg_hours = 0.0
    if resolved_list:
        total_hours = sum(
            (c.resolved_at - c.created_at).total_seconds() / 3600.0 for c in resolved_list
        )
        avg_hours = round(total_hours / len(resolved_list), 1)

    overdue_complaints = [c for c in all_complaints if c.is_overdue]

    # Chart data: by ward
    ward_rows = (
        db.session.query(Ward.name, func.count(Complaint.id))
        .outerjoin(Complaint, Ward.id == Complaint.ward_id)
        .group_by(Ward.id)
        .all()
    )
    ward_labels = [r[0] for r in ward_rows]
    ward_counts = [r[1] for r in ward_rows]

    # Chart data: by category
    cat_rows = (
        db.session.query(Category.name, func.count(Complaint.id))
        .outerjoin(Complaint, Category.id == Complaint.category_id)
        .group_by(Category.id)
        .all()
    )
    cat_labels = [r[0] for r in cat_rows]
    cat_counts = [r[1] for r in cat_rows]

    # Chart data: by month
    month_counts_map = {}
    for c in sorted(all_complaints, key=lambda x: x.created_at):
        key = c.created_at.strftime("%Y-%m")
        month_counts_map[key] = month_counts_map.get(key, 0) + 1

    return render_template(
        "admin/dashboard.html",
        total=total,
        pending=pending,
        in_progress=in_progress,
        resolved=resolved,
        avg_hours=avg_hours,
        overdue_complaints=overdue_complaints,
        ward_labels=ward_labels,
        ward_counts=ward_counts,
        cat_labels=cat_labels,
        cat_counts=cat_counts,
        month_labels=list(month_counts_map.keys()),
        month_counts=list(month_counts_map.values()),
        pending_approvals=pending_approvals,
    )


@app.route("/admin/approvals")
@role_required("admin")
def admin_approvals():
    pending = (
        Complaint.query.filter_by(worker_update_status="Pending")
        .order_by(Complaint.worker_update_submitted_at.desc())
        .all()
    )
    decided = (
        Complaint.query.filter(
            Complaint.worker_update_status.in_(["Approved", "Disagreed"])
        )
        .order_by(Complaint.worker_update_decided_at.desc())
        .limit(20)
        .all()
    )
    return render_template(
        "admin/approvals.html",
        pending=pending,
        decided=decided,
    )


@app.route("/admin/notifications")
@role_required("admin")
def admin_notifications():
    items = (
        Notification.query.filter_by(user_id=current_user.id)
        .order_by(Notification.created_at.desc())
        .all()
    )
    for item in items:
        item.is_read = True
    db.session.commit()
    return render_template("admin/notifications.html", notifications=items)


@app.route("/admin/complaints")
@role_required("admin")
def admin_complaints():
    search = request.args.get("search", "").strip()
    status = request.args.get("status", "").strip()
    ward_id = request.args.get("ward_id", type=int)
    category_id = request.args.get("category_id", type=int)
    date_from = request.args.get("date_from", "").strip()
    date_to = request.args.get("date_to", "").strip()
    sort_by = request.args.get("sort", "newest")
    view_tab = request.args.get("view", "all")
    page = request.args.get("page", 1, type=int)

    query = Complaint.query
    if view_tab == "pending":
        query = query.filter(Complaint.status != "Resolved")
    elif view_tab == "completed":
        query = query.filter(Complaint.status == "Resolved")
    if search:
        like_term = f"%{search}%"
        query = query.filter(
            (Complaint.complaint_code.ilike(like_term))
            | (Complaint.description.ilike(like_term))
        )
    if status:
        query = query.filter(Complaint.status == status)
    if ward_id:
        query = query.filter(Complaint.ward_id == ward_id)
    if category_id:
        query = query.filter(Complaint.category_id == category_id)
    if date_from:
        try:
            dt_from = datetime.strptime(date_from, "%Y-%m-%d")
            query = query.filter(Complaint.created_at >= dt_from)
        except ValueError:
            pass
    if date_to:
        try:
            dt_to = datetime.strptime(date_to, "%Y-%m-%d").replace(hour=23, minute=59, second=59)
            query = query.filter(Complaint.created_at <= dt_to)
        except ValueError:
            pass

    if sort_by == "oldest":
        query = query.order_by(Complaint.created_at.asc())
    elif sort_by == "priority":
        query = query.order_by(Complaint.priority.asc(), Complaint.created_at.desc())
    else:
        query = query.order_by(Complaint.created_at.desc())

    pagination = query.paginate(
        page=page, per_page=app.config["COMPLAINTS_PER_PAGE"], error_out=False
    )

    return render_template(
        "admin/complaints.html",
        pagination=pagination,
        complaints=pagination.items,
        wards=Ward.query.order_by(Ward.name.asc()).all(),
        categories=Category.query.order_by(Category.name.asc()).all(),
        filters={
            "search": search,
            "status": status,
            "ward_id": ward_id,
            "category_id": category_id,
            "date_from": date_from,
            "date_to": date_to,
            "sort": sort_by,
            "view": view_tab,
        },
    )


@app.route("/admin/complaints/<int:complaint_id>/delete", methods=["POST"])
@role_required("admin")
def delete_completed_complaint_admin(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    if complaint.status != "Resolved":
        flash("Only completed complaints can be deleted.", "warning")
        return redirect(url_for("admin_complaints", view="completed"))

    complaint_code = complaint.complaint_code
    for photo_path in (
        complaint.photo_path,
        complaint.after_photo_path,
        complaint.pending_after_photo_path,
    ):
        if photo_path:
            absolute_path = os.path.join(app.static_folder, photo_path)
            if os.path.isfile(absolute_path):
                os.remove(absolute_path)

    db.session.delete(complaint)
    db.session.commit()
    flash(f"Completed complaint {complaint_code} was deleted.", "success")
    return redirect(url_for("admin_complaints", view="completed"))


@app.route("/admin/complaints/<int:complaint_id>", methods=["GET", "POST"])
@role_required("admin")
def admin_complaint_detail(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    workers = User.query.filter_by(role="worker").order_by(User.name.asc()).all()

    if request.method == "POST":
        new_status = request.form.get("status", complaint.status)
        new_priority = request.form.get("priority", complaint.priority)
        sla_hours = request.form.get("sla_hours", type=int)
        assigned_to = request.form.get("assigned_to", type=int)
        remarks = request.form.get("admin_remarks", "").strip()
        after_photo = request.files.get("after_photo")

        if after_photo and after_photo.filename:
            try:
                complaint.after_photo_path = save_uploaded_image(after_photo)
            except ValueError as exc:
                flash(str(exc), "danger")
                return redirect(url_for("admin_complaint_detail", complaint_id=complaint.id))

        status_changed = new_status != complaint.status
        complaint.status = new_status
        if new_priority in ("Low", "Normal", "High", "Urgent"):
            complaint.priority = new_priority
        if sla_hours and sla_hours > 0:
            complaint.due_at = utcnow() + timedelta(hours=sla_hours)
        complaint.assigned_to = assigned_to if assigned_to else None
        complaint.admin_remarks = remarks

        if new_status == "Resolved" and not complaint.resolved_at:
            complaint.resolved_at = utcnow()
        elif new_status != "Resolved":
            complaint.resolved_at = None

        if status_changed:
            db.session.add(
                StatusHistory(
                    complaint_id=complaint.id,
                    status=new_status,
                    changed_by=current_user.id,
                )
            )
            add_notification(
                complaint.user_id,
                f"Your complaint {complaint.complaint_code} status changed to {new_status}.",
            )
            if complaint.assigned_to:
                add_notification(
                    complaint.assigned_to,
                    f"Complaint {complaint.complaint_code} is assigned to you ({new_status}).",
                )

        db.session.commit()
        flash("Complaint updated successfully.", "success")
        return redirect(url_for("admin_complaint_detail", complaint_id=complaint.id))

    return render_template(
        "admin/complaint_detail.html", complaint=complaint, workers=workers
    )


@app.route("/admin/complaints/<int:complaint_id>/approval", methods=["POST"])
@role_required("admin")
def admin_approve_worker_update(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    if complaint.worker_update_status != "Pending":
        flash("This worker update is not waiting for approval.", "warning")
        return redirect(url_for("admin_complaint_detail", complaint_id=complaint.id))

    decision = request.form.get("decision")
    remarks = request.form.get("admin_remarks", "").strip()
    if decision not in ("Approve", "Disagree"):
        flash("Invalid approval decision.", "danger")
        return redirect(url_for("admin_complaint_detail", complaint_id=complaint.id))

    complaint.worker_update_status = "Approved" if decision == "Approve" else "Disagreed"
    complaint.worker_update_admin_remarks = remarks
    complaint.worker_update_decided_at = utcnow()

    if decision == "Approve":
        complaint.status = complaint.pending_status
        if remarks:
            complaint.admin_remarks = remarks
        if complaint.pending_remarks:
            complaint.admin_remarks = (
                f"{complaint.admin_remarks}\nWorker remarks: {complaint.pending_remarks}".strip()
                if complaint.admin_remarks
                else f"Worker remarks: {complaint.pending_remarks}"
            )
        if complaint.pending_after_photo_path:
            complaint.after_photo_path = complaint.pending_after_photo_path
        if complaint.status == "Resolved":
            complaint.resolved_at = utcnow()
        complaint.refresh_priority()
        status_note = f"Worker update approved: {complaint.pending_status}"
    else:
        status_note = "Worker update disagreed"

    db.session.add(
        StatusHistory(
            complaint_id=complaint.id,
            status=complaint.status,
            changed_by=current_user.id,
        )
    )
    add_notification(
        complaint.user_id,
        f"Your complaint {complaint.complaint_code} worker update was "
        + ("approved." if decision == "Approve" else "disagreed."),
    )
    if complaint.assigned_to:
        add_notification(
            complaint.assigned_to,
            f"Your update for {complaint.complaint_code} was "
            + ("approved." if decision == "Approve" else "disagreed."),
        )
    db.session.commit()
    flash(status_note + ".", "success" if decision == "Approve" else "warning")
    return redirect(url_for("admin_complaint_detail", complaint_id=complaint.id))


@app.route("/admin/hotspots")
@role_required("admin")
def admin_hotspots():
    complaints = Complaint.query.all()
    ward_stats = (
        db.session.query(Ward.name, func.count(Complaint.id))
        .join(Complaint, Ward.id == Complaint.ward_id)
        .group_by(Ward.id)
        .order_by(func.count(Complaint.id).desc())
        .all()
    )
    return render_template(
        "admin/hotspots.html", complaints=complaints, ward_stats=ward_stats
    )


@app.route("/admin/export-csv")
@role_required("admin")
def admin_export_csv():
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Complaint Code",
            "Reporter",
            "Ward",
            "Category",
            "Status",
            "Priority",
            "Assigned Worker",
            "Upvotes",
            "Created At",
            "Resolved At",
            "Description",
        ]
    )
    for c in Complaint.query.order_by(Complaint.created_at.desc()).all():
        writer.writerow(
            [
                c.complaint_code,
                c.reporter.name,
                c.ward.name,
                c.category.name,
                c.status,
                c.priority,
                c.worker.name if c.worker else "Unassigned",
                c.upvote_count,
                c.created_at.strftime("%Y-%m-%d %H:%M"),
                c.resolved_at.strftime("%Y-%m-%d %H:%M") if c.resolved_at else "",
                c.description,
            ]
        )
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=cleancity_complaints.csv"},
    )


@app.route("/admin/manage", methods=["GET", "POST"])
@role_required("admin")
def admin_manage():
    if request.method == "POST":
        action = request.form.get("action")
        if action == "add_ward":
            name = request.form.get("name", "").strip()
            if name and not Ward.query.filter_by(name=name).first():
                db.session.add(Ward(name=name))
                db.session.commit()
                flash("Ward added.", "success")
        elif action == "delete_ward":
            ward = Ward.query.get(request.form.get("id", type=int))
            if ward and ward.complaints.count() == 0:
                db.session.delete(ward)
                db.session.commit()
                flash("Ward deleted.", "info")
            else:
                flash("Cannot delete ward with existing complaints.", "danger")
        elif action == "add_category":
            name = request.form.get("name", "").strip()
            if name and not Category.query.filter_by(name=name).first():
                db.session.add(Category(name=name))
                db.session.commit()
                flash("Category added.", "success")
        elif action == "delete_category":
            cat = Category.query.get(request.form.get("id", type=int))
            if cat and cat.complaints.count() == 0:
                db.session.delete(cat)
                db.session.commit()
                flash("Category deleted.", "info")
            else:
                flash("Cannot delete category with existing complaints.", "danger")
        elif action == "add_worker":
            name = request.form.get("name", "").strip()
            email = request.form.get("email", "").strip().lower()
            phone = request.form.get("phone", "").strip()
            password = request.form.get("password", "").strip()
            if all([name, email, phone, password]) and not User.query.filter_by(email=email).first():
                worker = User(name=name, email=email, phone=phone, role="worker")
                worker.set_password(password)
                db.session.add(worker)
                db.session.commit()
                flash("Sanitation worker added.", "success")
            else:
                flash("Invalid worker details or email already exists.", "danger")
        elif action == "delete_worker":
            worker = User.query.get(request.form.get("id", type=int))
            if worker and worker.role == "worker":
                for c in worker.assigned_complaints:
                    c.assigned_to = None
                db.session.delete(worker)
                db.session.commit()
                flash("Worker removed.", "info")
        return redirect(url_for("admin_manage"))

    return render_template(
        "admin/manage.html",
        wards=Ward.query.order_by(Ward.name.asc()).all(),
        categories=Category.query.order_by(Category.name.asc()).all(),
        workers=User.query.filter_by(role="worker").order_by(User.name.asc()).all(),
    )


# -------------------- WORKER ROUTES --------------------


@app.route("/worker/dashboard")
@role_required("worker")
def worker_dashboard():
    tasks = (
        Complaint.query.filter_by(assigned_to=current_user.id)
        .order_by(Complaint.created_at.desc())
        .all()
    )
    pending_tasks = [t for t in tasks if t.status != "Resolved"]
    completed_tasks = [t for t in tasks if t.status == "Resolved"]
    return render_template(
        "worker/dashboard.html",
        pending_tasks=pending_tasks,
        completed_tasks=completed_tasks,
    )


@app.route("/worker/tasks/<int:complaint_id>/update", methods=["POST"])
@role_required("worker")
def worker_update_task(complaint_id):
    complaint = Complaint.query.get_or_404(complaint_id)
    if complaint.assigned_to != current_user.id:
        abort(403)
    if complaint.worker_update_status == "Pending":
        flash("An update is already waiting for administrator approval.", "warning")
        return redirect(url_for("worker_dashboard"))

    new_status = request.form.get("status")
    if new_status not in ("In Progress", "Resolved"):
        flash("Invalid status update.", "danger")
        return redirect(url_for("worker_dashboard"))

    proof_photo = request.files.get("after_photo")
    if proof_photo and proof_photo.filename:
        try:
            complaint.pending_after_photo_path = save_uploaded_image(proof_photo)
        except ValueError as exc:
            flash(str(exc), "danger")
            return redirect(url_for("worker_dashboard"))

    complaint.worker_update_status = "Pending"
    complaint.pending_status = new_status
    complaint.pending_remarks = request.form.get("remarks", "").strip()
    complaint.worker_update_submitted_by = current_user.id
    complaint.worker_update_submitted_at = utcnow()
    complaint.worker_update_admin_remarks = None
    complaint.worker_update_decided_at = None
    db.session.add(
        StatusHistory(
            complaint_id=complaint.id,
            status=complaint.status,
            changed_by=current_user.id,
            timestamp=utcnow(),
        )
    )
    for admin in User.query.filter_by(role="admin").all():
        add_notification(
            admin.id,
            f"Worker update for {complaint.complaint_code} is waiting for approval: {new_status}.",
        )
    db.session.commit()
    flash(f"Task {complaint.complaint_code} update submitted for administrator approval.", "success")
    return redirect(url_for("worker_dashboard"))


# -------------------- ERROR HANDLERS --------------------


@app.errorhandler(403)
def forbidden(e):
    return render_template("errors/403.html"), 403


@app.errorhandler(404)
def not_found(e):
    return render_template("errors/404.html"), 404


@app.errorhandler(413)
def file_too_large(e):
    flash("Uploaded image exceeds the 5 MB limit.", "danger")
    return redirect(request.referrer or url_for("index"))


with app.app_context():
    db.create_all()
    cols = [row[1] for row in db.session.execute(text("PRAGMA table_info(complaints)"))]
    new_columns = {
        "due_at": "DATETIME",
        "worker_update_status": "VARCHAR(30) DEFAULT 'None'",
        "pending_status": "VARCHAR(30)",
        "pending_remarks": "TEXT",
        "pending_after_photo_path": "VARCHAR(255)",
        "worker_update_submitted_by": "INTEGER",
        "worker_update_submitted_at": "DATETIME",
        "worker_update_admin_remarks": "TEXT",
        "worker_update_decided_at": "DATETIME",
    }
    changed = False
    for column, column_type in new_columns.items():
        if column not in cols:
            db.session.execute(text(f"ALTER TABLE complaints ADD COLUMN {column} {column_type}"))
            changed = True
    if changed:
        db.session.commit()
    seed_database()


if __name__ == "__main__":
    app.run(debug=True)
