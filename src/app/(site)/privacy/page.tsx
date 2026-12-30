export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-14">
      <span className="badge badge-blue">Legal</span>
      <h1 className="mt-4 font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight">Privacy Policy</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--subtle)" }}>Last updated: December 29, 2026</p>
      <div className="prose-legal mt-6">
        <p>
          This Privacy Policy explains what information PostBridge (&quot;PostBridge&quot;, &quot;we&quot;, &quot;us&quot;) collects, how we use it, and the choices you have. PostBridge lets you connect social media accounts, compose posts and publish or schedule them across platforms.
        </p>

        <h2>1. Information we collect</h2>
        <ul>
          <li><strong>Account data:</strong> your name, email address, a hashed password, and workspace settings you provide.</li>
          <li><strong>Connected account data:</strong> when you authorize a social network, we receive an access token (and refresh token where provided), the account name, handle, avatar, account ID and the scopes you granted. Tokens are encrypted at rest with AES-256-GCM.</li>
          <li><strong>Content data:</strong> posts, captions, destination versions, links, scheduled times, media files you upload, and the results of publishing attempts (post IDs, URLs, error messages).</li>
          <li><strong>Usage data:</strong> publishing counts, AI generation counts, feature usage events, sign-in times and IP address, and audit records of sensitive actions.</li>
          <li><strong>Support data:</strong> messages you send through the contact form.</li>
        </ul>

        <h2>2. How we use information</h2>
        <ul>
          <li>To provide the service: authenticate you, run your workspace, publish content to the destinations you select, schedule jobs and show analytics.</li>
          <li>To enforce plan limits and prevent abuse, fraud and duplicate publishing.</li>
          <li>To secure the service: audit logs, rate limiting, session management and troubleshooting.</li>
          <li>To send transactional emails such as email verification and password reset.</li>
        </ul>
        <p>We do not sell your personal information. We do not use your post content for advertising.</p>

        <h2>3. Sharing with social platforms</h2>
        <p>
          When you publish, PostBridge sends your caption, media and link to the selected platform&apos;s API on your behalf, using the authorization you granted. Each platform processes that content under its own privacy policy. You can disconnect an account at any time; we delete its stored tokens immediately.
        </p>

        <h2>4. Service providers</h2>
        <p>
          We use a payment processor (Stripe) when paid plans are enabled, an optional AI provider when the AI assistant is enabled, and email delivery infrastructure when configured. These providers only receive what is needed for their function.
        </p>

        <h2>5. Data retention and deletion</h2>
        <p>
          We keep your data while your account is active. You can delete individual posts, media and drafts in the dashboard. Deleting your account in Settings → Danger zone permanently removes your profile, workspaces, posts, destinations, media files, connected account tokens and jobs. Audit records needed for security may be retained in aggregate or minimal form.
        </p>

        <h2>6. Security</h2>
        <ul>
          <li>Passwords are hashed with scrypt and a per-user salt.</li>
          <li>Session cookies are HTTP-only, SameSite=Lax and Secure in production.</li>
          <li>OAuth tokens are encrypted at rest and never sent to the browser.</li>
          <li>Every workspace record is scoped to your workspace membership on the server.</li>
          <li>State-changing API requests are checked against the request origin, and sensitive endpoints are rate-limited.</li>
        </ul>

        <h2>7. Your rights</h2>
        <p>
          You can access, correct, export or delete your personal data. Most controls are in the dashboard (Settings). For other requests, contact us through the <a href="/contact">contact page</a>. Depending on your location you may have rights under laws such as the GDPR or CCPA, including the right to object or lodge a complaint with a supervisory authority.
        </p>

        <h2>8. Cookies</h2>
        <p>
          We use strictly necessary cookies: a session cookie, an active-workspace cookie, a theme preference cookie, and a short-lived OAuth state cookie. We do not use advertising cookies.
        </p>

        <h2>9. Changes</h2>
        <p>We may update this policy. Material changes will be announced in the app or by email. The &quot;Last updated&quot; date shows when this version took effect.</p>

        <h2>10. Contact</h2>
        <p>Questions about privacy? Use our <a href="/contact">contact page</a>.</p>
      </div>
    </div>
  );
}
