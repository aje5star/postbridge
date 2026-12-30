import { Mail, MessageSquareText, Clock, LifeBuoy } from "lucide-react";
import { ContactForm } from "@/components/marketing/ContactForm";

export const metadata = { title: "Contact" };

export default function ContactPage() {
  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-canvas -z-10" />
        <div className="absolute inset-0 grid-lines -z-10 opacity-50" />
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-16 pb-16 grid lg:grid-cols-[1fr_1.2fr] gap-10 items-start">
          <div>
            <span className="badge badge-blue">Contact</span>
            <h1 className="mt-4 font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold tracking-tight">We are here to help</h1>
            <p className="mt-4 text-lg" style={{ color: "var(--muted)" }}>
              Questions about connecting an account, a failed publish or your plan? Send us a message and we will get back to you.
            </p>
            <div className="mt-8 space-y-4">
              {[
                { icon: MessageSquareText, title: "Sales & billing", text: "Plan questions, invoices, upgrades and cancellations." },
                { icon: LifeBuoy, title: "Technical support", text: "Include the platform name and the error message you saw so we can help faster." },
                { icon: Clock, title: "Response time", text: "Usually within one business day. Pro users get priority support." },
                { icon: Mail, title: "Privacy requests", text: "Account deletion is available in Settings → Danger zone. For other privacy requests, write to us here." },
              ].map((c) => (
                <div key={c.title} className="flex gap-3.5">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border" style={{ background: "var(--surface-2)", color: "var(--primary)" }}>
                    <c.icon size={18} />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">{c.title}</p>
                    <p className="text-sm" style={{ color: "var(--muted)" }}>{c.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="card p-6 sm:p-8">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold mb-5">Send a message</h2>
            <ContactForm />
          </div>
        </div>
      </section>
    </div>
  );
}
