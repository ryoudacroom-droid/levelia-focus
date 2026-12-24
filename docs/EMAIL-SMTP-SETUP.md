# إعداد إيميلات التأكيد + Brevo Free SMTP (300 إيميل/يوم مجاناً)

دليل سريع (3 دقائق) لحل حد Supabase الافتراضي (2–4 إيميلات/ساعة) وتفعيل **كود التأكيد المكوّن من 6 أرقام (`{{ .Token }}`)** + **رابط التأكيد الآمن لكل المتصفحات (`token_hash`)**.

> **English summary:** Connect Brevo's free SMTP relay (`300 emails/day` = `9,000/month`) in Supabase (`Authentication → Notifications → SMTP Settings`), configure Site/Redirect URLs, paste the two HTML templates below (which include both the 6-digit OTP code and a PKCE-safe `token_hash` verification link), and raise `Authentication → Rate Limits`.

---

## 1. URL Configuration (إعداد الروابط في Supabase)

افتح: **Supabase Dashboard → Project `vhyhoqfuxmtoybivwetg` → Authentication → URL Configuration**

- **Site URL:**
  ```text
  https://levelia-focus.pages.dev
  ```
- **Redirect URLs (أضف):**
  ```text
  https://levelia-focus.pages.dev/**
  ```

اضغط **Save**.

---

## 2. Brevo Free Custom SMTP Setup (3 دقائق — مجاني بدون كارت)

### الخطوة 1: إنشاء حساب Brevo مجاني وتفعيل SMTP
1. ادخل على [https://www.brevo.com](https://www.brevo.com) وسجّل حساب مجاني (**Free Plan: 300 emails/day ≈ 9,000/month**).
2. من **Senders, Domains & Dedicated IPs → Senders** أضف إيميل الإرسال (مثل `noreply@yourdomain.com` أو إيميلك الشخصي) وفعّله من الرسالة اللي هتوصل لك.
3. من **SMTP & API → SMTP** انسخ:
   - **SMTP Server:** `smtp-relay.brevo.com`
   - **Port:** `587`
   - **Login:** الإيميل الظاهر في صفحة SMTP في Brevo (عادةً ينتهي بـ `@smtp-brevo.com`)
   - **Password:** أنشئ **SMTP Key** جديدة وانسخها (مش كلمة سر الحساب).

### الخطوة 2: ربط SMTP داخل Supabase
افتح: **Supabase Dashboard → Authentication → Notifications → SMTP Settings**

فعّل **Enable Custom SMTP** واكتب:
- **Sender email:** نفس الإيميل المفعّل في Brevo
- **Sender name:** `Levelia Focus`
- **Host:** `smtp-relay.brevo.com`
- **Port number:** `587`
- **Username:** الـ SMTP Login من Brevo
- **Password:** الـ SMTP Key من Brevo
- **Minimum interval per user:** `60` (ثانية)

اضغط **Save**.

### الخطوة 3: رفع حد الإرسال في Supabase
افتح: **Supabase Dashboard → Authentication → Rate Limits**

ارفع **Rate limit for sending emails** (مثلاً إلى `100` أو `150` إيميل/ساعة بما يناسب حد Brevo اليومي 300/يوم) واضغط **Save**.

---

## 3. Copy-Paste Supabase Email Templates

افتح: **Supabase Dashboard → Authentication → Notifications → Email Templates**

### A) Confirm signup (تأكيد حساب جديد)

**Subject:**
```text
Levelia Focus — Verification Code: {{ .Token }}
```

**Body (HTML):**
```html
<div style="background:#0D0F14;color:#F3F4F6;font-family:Arial,Helvetica,sans-serif;padding:28px;border-radius:16px;max-width:520px;margin:0 auto;border:1px solid #262B38;">
  <h2 style="margin:0 0 8px;color:#F5B942;font-size:20px;">Levelia Focus</h2>
  <p style="margin:0 0 18px;color:#A1A8B8;font-size:14px;line-height:1.6;">
    Confirm your email to activate cloud sync and claim your <strong>5 unopened 1★ Star Chests</strong>.<br />
    أكّد بريدك الإلكتروني لتفعيل المزامنة السحابية واستلام <strong>٥ صناديق نجمة 1★</strong>.
  </p>

  <div style="background:#181B23;border:1px solid #F5B942;border-radius:12px;padding:18px;text-align:center;margin:20px 0;">
    <div style="color:#A1A8B8;font-size:12px;margin-bottom:6px;">
      6-digit verification code / كود التأكيد المكوّن من 6 أرقام
    </div>
    <div style="font-family:monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#F5B942;">
      {{ .Token }}
    </div>
  </div>

  <p style="margin:18px 0 12px;color:#A1A8B8;font-size:13px;line-height:1.6;">
    Or click the button below (works across browsers and Android):<br />
    أو اضغط الزر التالي لتأكيد الإيميل مباشرةً من أي متصفح:
  </p>

  <div style="text-align:center;margin:20px 0;">
    <a href="{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=signup"
       style="display:inline-block;background:#F5B942;color:#0D0F14;text-decoration:none;font-weight:800;font-size:14px;padding:12px 24px;border-radius:10px;">
      Confirm Email / تأكيد الإيميل
    </a>
  </div>

  <p style="margin:18px 0 0;color:#6B7280;font-size:12px;line-height:1.5;">
    After confirming in your browser, return to the app — it syncs automatically, or tap <strong>"I confirmed — Check now" / «أكّدت الإيميل — تحقّق الآن»</strong>.
  </p>
</div>
```

---

### B) Change Email Address (تأكيد / تغيير بريد الاسترداد)

**Subject:**
```text
Levelia Focus — Confirm Recovery Email: {{ .Token }}
```

**Body (HTML):**
```html
<div style="background:#0D0F14;color:#F3F4F6;font-family:Arial,Helvetica,sans-serif;padding:28px;border-radius:16px;max-width:520px;margin:0 auto;border:1px solid #262B38;">
  <h2 style="margin:0 0 8px;color:#F5B942;font-size:20px;">Levelia Focus</h2>
  <p style="margin:0 0 18px;color:#A1A8B8;font-size:14px;line-height:1.6;">
    Confirm <strong>{{ .NewEmail }}</strong> as your recovery email to unlock <strong>5 unopened 1★ Star Chests</strong>.<br />
    أكّد <strong>{{ .NewEmail }}</strong> كبريد الاسترداد الخاص بحسابك لاستلام <strong>٥ صناديق نجمة 1★</strong>.
  </p>

  <div style="background:#181B23;border:1px solid #F5B942;border-radius:12px;padding:18px;text-align:center;margin:20px 0;">
    <div style="color:#A1A8B8;font-size:12px;margin-bottom:6px;">
      6-digit verification code / كود التأكيد المكوّن من 6 أرقام
    </div>
    <div style="font-family:monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#F5B942;">
      {{ .Token }}
    </div>
  </div>

  <p style="margin:18px 0 12px;color:#A1A8B8;font-size:13px;line-height:1.6;">
    Or click the button below (PKCE-safe — works even if opened in Chrome on Android):<br />
    أو اضغط الزر التالي لتأكيد الإيميل مباشرةً (آمن حتى لو فُتح في متصفح آخر):
  </p>

  <div style="text-align:center;margin:20px 0;">
    <a href="{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=email_change"
       style="display:inline-block;background:#F5B942;color:#0D0F14;text-decoration:none;font-weight:800;font-size:14px;padding:12px 24px;border-radius:10px;">
      Confirm Email Change / تأكيد بريد الاسترداد
    </a>
  </div>

  <p style="margin:18px 0 0;color:#6B7280;font-size:12px;line-height:1.5;">
    Enter the 6-digit code inside <strong>Account Settings</strong> in the app to verify instantly without leaving Levelia Focus, or tap <strong>"I confirmed — Check now" / «أكّدت الإيميل — تحقّق الآن»</strong> after clicking the link.
  </p>
</div>
```

---

## 4. Quick Checklist (مراجعة سريعة)
- [ ] **Site URL** = `https://levelia-focus.pages.dev`
- [ ] **Redirect URLs** includes `https://levelia-focus.pages.dev/**`
- [ ] **Brevo SMTP** enabled on `smtp-relay.brevo.com:587`
- [ ] **Rate Limits** raised above default 2–4/hour
- [ ] **Confirm signup** & **Change Email Address** templates saved with `{{ .Token }}` and `token_hash` link
- [ ] Note: If **Double confirm email changes** is enabled in Supabase Auth settings, confirm both emails (or turn it off for legacy `@leveliafocus.app` synthetic addresses so users only confirm their real new email once).
