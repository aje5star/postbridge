export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-14">
      <span className="badge badge-violet">Legal</span>
      <h1 className="mt-4 font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight">Terms of Service</h1>
      <p className="mt-2 text-sm" style={{ color: "var(--subtle)" }}>Last updated: December 29, 2026</p>
      <div className="prose-legal mt-6">
        <p>
          These Terms of Service (&quot;Terms&quot;) govern your use of PostBridge. By creating an account or using the service, you agree to these Terms. If you use PostBridge on behalf of an organization, you agree on its behalf.
        </p>

        <h2>1. The service</h2>
        <p>
          PostBridge is a dashboard that lets you connect social media accounts, compose content, tailor it for each destination, and publish or schedule it. Publishing depends on third-party platform APIs, which PostBridge does not control.
        </p>

        <h2>2. Accounts and eligibility</h2>
        <ul>
          <li>You must provide accurate registration information and keep your password secure.</li>
          <li>You are responsible for activity under your account and for the social accounts you connect.</li>
          <li>You must be at least 16 years old, or the minimum age required in your country.</li>
        </ul>

        <h2>3. Acceptable use</h2>
        <ul>
          <li>Do not publish spam, malware, illegal content, or content that violates the rules of the destination platform.</li>
          <li>Do not attempt to access another user&apos;s workspace or data, probe or bypass security controls, or disrupt the service.</li>
          <li>Do not use automated means to create accounts or exceed rate limits.</li>
          <li>Follow each platform&apos;s terms and developer policies; your use of a platform through PostBridge is also governed by that platform.</li>
        </ul>
        <p>We may suspend or terminate accounts that violate these rules.</p>

        <h2>4. Your content</h2>
        <p>
          You keep ownership of the content you upload. You grant PostBridge a limited license to store, process and transmit your content solely to operate the service and deliver it to the destinations you select.
        </p>

        <h2>5. Plans, limits and billing</h2>
        <ul>
          <li>The Free plan and Pro plan have limits (workspaces, connected profiles, monthly publishing actions, upload sizes) shown on the pricing page and in the app. Limits may be configured by the operator.</li>
          <li>Paid subscriptions are processed by Stripe. Where billing is enabled, charges recur monthly or yearly until cancelled. You can cancel in the billing portal; access continues to the end of the paid period.</li>
          <li>We may change prices with advance notice; changes apply to future billing periods.</li>
        </ul>

        <h2>6. Third-party services</h2>
        <p>
          Social platforms, payment processing and optional AI providers are third-party services. Their availability, API changes, review processes or outages can affect publishing. PostBridge reports failures honestly and is not liable for third-party decisions such as rate limits, suspensions or rejections.
        </p>

        <h2>7. Disclaimers</h2>
        <p>
          The service is provided &quot;as is&quot; and &quot;as available&quot; without warranties of any kind, to the extent permitted by law. We do not warrant uninterrupted or error-free operation or that every platform will accept every post.
        </p>

        <h2>8. Limitation of liability</h2>
        <p>
          To the extent permitted by law, PostBridge is not liable for indirect, incidental or consequential damages, or for loss of profits, data or goodwill. Our total liability for claims relating to the service is limited to the amount you paid us in the 3 months before the claim, or USD 20 if you use a free plan.
        </p>

        <h2>9. Termination</h2>
        <p>
          You may stop using PostBridge and delete your account at any time in Settings. We may suspend or terminate the service with notice where practical. Sections on content, disclaimers and liability survive termination.
        </p>

        <h2>10. Changes to these Terms</h2>
        <p>We may update these Terms. We will post the new version on this page with an updated date and, for material changes, notify you in the app or by email.</p>

        <h2>11. Contact</h2>
        <p>Questions about these Terms? Reach us through the <a href="/contact">contact page</a>.</p>
      </div>
    </div>
  );
}
