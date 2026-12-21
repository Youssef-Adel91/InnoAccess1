import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_PASS,
  },
});

// ---------------------------------------------------------
// ✅ New Security Functions (OTP & Verification)
// ---------------------------------------------------------

/**
 * Options accepted by sendVerificationEmail.
 * Using an object so callers don't have to remember argument order.
 */
interface VerificationEmailOptions {
  recipientEmail: string;
  recipientName: string;
  otp: string;
}

/**
 * Send an OTP verification email.
 * Always logs the OTP to the console so it can be retrieved from
 * Vercel Function Logs (or the local terminal) even if SMTP fails.
 */
export async function sendVerificationEmail(options: VerificationEmailOptions): Promise<boolean> {
  const { recipientEmail, recipientName, otp } = options;

  // ── DEV / PROD BYPASS ─────────────────────────────────────────────────────
  // The OTP is ALWAYS printed here.  On Vercel, open the Dashboard →
  // Functions → Logs tab to find it even if the email is never delivered.
  console.log('============================================');
  console.log('🔑 OTP VERIFICATION CODE');
  console.log(`📧 Email : ${recipientEmail}`);
  console.log(`👤 Name  : ${recipientName}`);
  console.log(`🔢 OTP   : ${otp}`);
  console.log('⏰ Expires in 15 minutes');
  console.log('============================================');
  // ─────────────────────────────────────────────────────────────────────────

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
      <h2 style="color: #2563eb; text-align: center;">Verify Your Email</h2>
      <p style="font-size: 16px; color: #333;">Hello ${recipientName},</p>
      <p style="font-size: 16px; color: #333;">Use the code below to verify your email address. This code will expire in 15 minutes.</p>
      <div style="background-color: #f3f4f6; padding: 15px; text-align: center; border-radius: 8px; margin: 20px 0;">
        <span style="font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #1f2937;">${otp}</span>
      </div>
      <p style="font-size: 14px; color: #666;">If you didn't request this, please ignore this email.</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: process.env.GMAIL_USER,
      to: recipientEmail,
      subject: 'Verify Your Email - InnoAccess',
      html,
    });
    return true;
  } catch (error) {
    // Non-fatal: the OTP is already in the console / Vercel logs above.
    console.error('EMAIL_DISPATCH_FAILED:', JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
    return false;
  }
}

/**
 * Options accepted by sendWelcomeEmail.
 */
interface WelcomeEmailOptions {
  recipientEmail: string;
  recipientName: string;
}

/**
 * Send a welcome email after successful email verification.
 */
export async function sendWelcomeEmail(options: WelcomeEmailOptions): Promise<boolean> {
  const { recipientEmail, recipientName } = options;

  console.log(`✅ Welcome email triggered for: ${recipientEmail} (${recipientName})`);

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #2563eb;">Welcome to InnoAccess! 🚀</h2>
      <p>Hello ${recipientName},</p>
      <p>Your email has been successfully verified. You can now access all features of the platform.</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: process.env.GMAIL_USER,
      to: recipientEmail,
      subject: 'Welcome to InnoAccess',
      html,
    });
    return true;
  } catch (error) {
    console.error('Welcome email failed:', error);
    return false;
  }
}

// ---------------------------------------------------------
// 🔧 Legacy Functions (Required for Build)
// ---------------------------------------------------------

/** Escape text that came from a person (a name, a reason) before it goes into email HTML. */
export function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function paragraphs(text: string): string {
  return escapeHtml(text)
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/**
 * Accepted: says what to do next. `nextStepUrl` is the trainer area of the site.
 */
export const getTrainerApprovalEmailTemplate = (name: string, nextStepUrl?: string) => `
  <h1>Congratulations ${escapeHtml(name)}!</h1>
  <p>Your trainer application has been accepted.</p>
  <p><strong>Next step:</strong> sign out and sign in again so your trainer access is active, then create your first course from your trainer dashboard${
    nextStepUrl ? `: <a href="${escapeHtml(nextStepUrl)}">${escapeHtml(nextStepUrl)}</a>` : '.'
  }</p>
  <p>Every lesson is reviewed by our team before students can see it.</p>
`;

/** Rejected: always carries the reviewer's reason. */
export const getTrainerRejectionEmailTemplate = (name: string, reason?: string) => `
  <h1>Hello ${escapeHtml(name)}</h1>
  <p>Thank you for your interest. Unfortunately, your application was not approved at this time.</p>
  ${reason ? `<p><strong>Reason from our team:</strong></p>${paragraphs(reason)}` : ''}
  <p>You can apply again after 24 hours.</p>
`;

/** Needs info: the reviewer's request, and where to answer it. */
export const getTrainerNeedsInfoEmailTemplate = (name: string, request: string, applyUrl?: string) => `
  <h1>Hello ${escapeHtml(name)}</h1>
  <p>We are reviewing your trainer application and need a little more information.</p>
  <p><strong>What we need:</strong></p>${paragraphs(request)}
  <p>Update your application${applyUrl ? ` here: <a href="${escapeHtml(applyUrl)}">${escapeHtml(applyUrl)}</a>` : ' from the trainer application page'}.</p>
`;

/** Path B: the lesson's video is on YouTube; the trainer pastes the link into the lesson. */
export const getYoutubeLinkReadyEmailTemplate = (
  name: string,
  lessonTitle: string,
  youtubeUrl: string,
  manageUrl?: string
) => `
  <h1>Hello ${escapeHtml(name)}</h1>
  <p>Your lesson <strong>${escapeHtml(lessonTitle)}</strong> has been edited and uploaded to the Inno Access YouTube channel as an unlisted video.</p>
  <p><strong>Next step:</strong> paste this link into the lesson so it goes live under your name:</p>
  <p><a href="${escapeHtml(youtubeUrl)}">${escapeHtml(youtubeUrl)}</a></p>
  ${manageUrl ? `<p>Open your course: <a href="${escapeHtml(manageUrl)}">${escapeHtml(manageUrl)}</a></p>` : ''}
`;

/** A lesson was sent back for changes, with the reviewer's reason. */
export const getLessonNeedsEditEmailTemplate = (name: string, lessonTitle: string, reason: string) => `
  <h1>Hello ${escapeHtml(name)}</h1>
  <p>Your lesson <strong>${escapeHtml(lessonTitle)}</strong> needs a change before it can go live.</p>
  <p><strong>What to change:</strong></p>${paragraphs(reason)}
`;

export const getPasswordResetEmailTemplate = (userName: string, resetUrl: string) => `
  <h1>Reset Your Password</h1>
  <p>Hello ${userName},</p>
  <p>Click <a href="${resetUrl}">here</a> to reset your password. This link expires in 1 hour.</p>
`;

export const getWorkshopReminderEmailTemplate = (userName: string, workshopTitle: string, date: string, joinUrl?: string) => `
  <h1>Workshop Reminder</h1>
  <p>Hello ${userName}, this is a reminder for your workshop "${workshopTitle}" on ${date}.</p>
  ${joinUrl ? `<p><a href="${joinUrl}">Click here to join the workshop</a></p>` : ''}
`;

export const getJobAcceptanceEmailTemplate = (userName: string, jobTitle: string) => `
  <h1>Congratulations!</h1>
  <p>Dear ${userName}, you have been accepted for the position: ${jobTitle}.</p>
`;

// ---------------------------------------------------------
// 📧 Payment & Broadcast Functions
// ---------------------------------------------------------

export async function sendEmail(options: { to: string; subject: string; html: string }) {
  return await transporter.sendMail({
    from: process.env.GMAIL_USER,
    to: options.to,
    subject: options.subject,
    html: options.html,
  });
}
