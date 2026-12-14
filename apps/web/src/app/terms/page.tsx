import React from "react";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";

export const metadata = {
  title: "Terms of Service | Replyza Buzz",
  description: "Replyza Buzz Terms of Service — Operated by Dayal Enterprises",
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-zinc-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-8 bg-white p-8 sm:p-12 rounded-2xl border border-zinc-200/80 shadow-xs">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-100 pb-6">
          <Link href="/" className="inline-flex items-center">
            <BrandLogo size="sm" priority />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-800 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Replyza
          </Link>
        </div>

        <div>
          <div className="flex items-center gap-2 text-indigo-600 mb-2">
            <FileText className="h-5 w-5" />
            <span className="text-xs font-semibold tracking-wider uppercase">Legal Agreements</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
            Terms of Service
          </h1>
          <p className="text-xs text-zinc-500 mt-1">Last updated: December 14, 2026</p>
        </div>

        <div className="prose prose-zinc prose-sm text-xs leading-relaxed text-zinc-600 space-y-6">
          <section>
            <h2 className="text-sm font-semibold text-zinc-900">1. Acceptance of Terms</h2>
            <p className="mt-1">
              <strong>Replyza Buzz</strong> (<code>https://replyza.buzz</code>) is provided by{" "}
              <strong>Dayal Enterprises</strong> (sole proprietorship, registered in Uttar Pradesh, India).
              By registering for or using Replyza Buzz, you agree to comply with and be bound by these Terms of Service,
              Meta&apos;s Platform Terms and Developer Policies, and the Instagram Community Guidelines. If you do not agree,
              do not use Replyza Buzz.
            </p>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900">2. Acceptable Use Policy</h2>
            <p className="mt-1">
              You agree not to use Replyza Buzz to send spam, unsolicited promotional messages violating Meta&apos;s Platform Terms
              or Instagram Community Guidelines, harassing content, or deceptive links. You are solely responsible for all
              comments and direct messages dispatched by automations configured under your workspace.
            </p>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900">3. Meta API &amp; Third-Party Platforms</h2>
            <p className="mt-1">
              Replyza Buzz relies on official Meta Graph APIs and Webhooks. Dayal Enterprises is not responsible for service
              interruptions, policy enforcement actions, rate limits, or account suspensions initiated by Meta.
            </p>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900">4. Account Termination &amp; Support</h2>
            <p className="mt-1">
              We reserve the right to suspend or terminate accounts that violate our Acceptable Use Policy, Meta Platform Terms,
              or Instagram Community Guidelines without prior notice. You may delete your account at any time from your Account
              Settings or contact us at{" "}
              <a href="mailto:support@replyza.buzz" className="text-indigo-600 underline font-medium">
                support@replyza.buzz
              </a>
              .
            </p>
          </section>
        </div>

        <div className="border-t border-zinc-100 pt-6 text-[11px] text-zinc-400 flex flex-wrap gap-4">
          <Link href="/privacy" className="hover:text-zinc-600">Privacy Policy</Link>
          <Link href="/data-deletion" className="hover:text-zinc-600">User Data Deletion</Link>
          <a href="mailto:support@replyza.buzz" className="hover:text-zinc-600">support@replyza.buzz</a>
          <span>&copy; 2026 Replyza Buzz — Operated by Dayal Enterprises.</span>
        </div>
      </div>
    </div>
  );
}
