(function () {
  // Feedback form: validates, then inserts into the Supabase `feedback` table.
  async function submitFeedback(p) {
    await window.SB.insert("feedback", {
      rating: p.rating,
      feedback: p.comment,
      name: p.name,
      email: p.email,
    });
  }

  const $ = (id) => document.getElementById(id);
  const dialog = $("feedback-dialog");
  const form = $("fb-form");
  const success = $("fb-success");
  const openBtn = $("feedback-btn");
  const submitBtn = $("fb-submit");
  const spinner = submitBtn.querySelector(".spinner");
  const label = submitBtn.querySelector(".btn__label");
  const errorBox = $("fb-error");
  const ratingGroup = form.querySelector(".rating");
  const comment = $("fb-comment");
  const email = $("fb-email");
  const closers = [$("fb-close"), $("fb-cancel"), $("fb-done")];
  let submitting = false;

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function setError(id, input, msg) {
    const el = $(id);
    el.hidden = !msg;
    el.textContent = msg || "";
    if (input) {
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  function validate() {
    const rating = form.querySelector("input[name=rating]:checked");
    const text = comment.value.trim();
    const mail = email.value.trim();
    setError("fb-rating-error", ratingGroup, rating ? "" : "Choose a rating from 1 to 5.");
    const tooLong = text.length > 2000;
    setError("fb-comment-error", comment, !text ? "Enter your feedback." : tooLong ? "Feedback must be 2,000 characters or fewer." : "");
    setError("fb-email-error", email, !mail || EMAIL_RE.test(mail) ? "" : "Enter a valid email address.");
    const firstBad = !rating ? form.querySelector("input[name=rating]")
      : !text || tooLong ? comment
      : mail && !EMAIL_RE.test(mail) ? email : null;
    if (firstBad) {
      firstBad.focus();
      return null;
    }
    return {
      rating: Number(rating.value),
      comment: text,
      name: $("fb-name").value.trim() || null,
      email: mail || null,
    };
  }

  function setSubmitting(on) {
    submitting = on;
    dialog.classList.toggle("is-submitting", on);
    submitBtn.setAttribute("aria-disabled", String(on));
    submitBtn.disabled = on;
    spinner.hidden = !on;
    label.textContent = on ? "Submitting…" : "Submit feedback";
    form.querySelectorAll("input, textarea").forEach((el) => (el.disabled = on));
  }

  function reset() {
    form.reset();
    setError("fb-rating-error", ratingGroup, "");
    setError("fb-comment-error", comment, "");
    setError("fb-email-error", email, "");
    errorBox.hidden = true;
    success.hidden = true;
    form.hidden = false;
    setSubmitting(false);
  }

  function open() {
    reset();
    dialog.showModal();
  }

  function close() {
    if (submitting) return; // don't dismiss mid-request
    dialog.close();
  }

  openBtn.addEventListener("click", open);
  closers.forEach((b) => b.addEventListener("click", close));
  // Esc and backdrop clicks
  dialog.addEventListener("cancel", (e) => { if (submitting) e.preventDefault(); });
  dialog.addEventListener("mousedown", (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener("close", () => openBtn.focus());

  // Clear a field's error as soon as the user fixes it.
  form.addEventListener("input", (e) => {
    if (e.target.name === "rating") setError("fb-rating-error", ratingGroup, "");
    else if (e.target === comment && comment.value.trim()) setError("fb-comment-error", comment, "");
    else if (e.target === email) setError("fb-email-error", email, "");
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return; // guard against duplicate submissions
    errorBox.hidden = true;
    const payload = validate();
    if (!payload) return;
    setSubmitting(true);
    try {
      await submitFeedback(payload);
      form.hidden = true;
      success.hidden = false;
      $("fb-success-title").focus(); // announces the confirmation
    } catch (err) {
      console.warn("Feedback not sent:", err);
      errorBox.textContent = "We couldn't send your feedback. Check your connection and try again.";
      errorBox.hidden = false;
    } finally {
      setSubmitting(false);
    }
    if (!errorBox.hidden) submitBtn.focus();
  });
})();
