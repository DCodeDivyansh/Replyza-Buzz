import React from "react";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";

export const metadata = {
  title: "Privacy Policy | Replyza Buzz",
  description: "Replyza Buzz Privacy Policy — Operated by Dayal Enterprises",
};

export default function PrivacyPage() {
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
            <Shield className="h-5 w-5" />
            <span className="text-xs font-semibold tracking-wider uppercase">Compliance & Trust</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
            Privacy Policy
          </h1>
          <p className="text-xs text-zinc-500 mt-1">Last updated: December 14, 2026</p>
        </div>

        <div className="prose prose-zinc prose-sm text-xs leading-relaxed text-zinc-600 space-y-6">
          <section>
            <h2 className="text-sm font-semibold text-zinc-900">1. Operator &amp; Information We Collect</h2>
            <p className="mt-1">
              <strong>Replyza Buzz</strong> (<code>https://replyza.buzz</code>) is operated by{" "}
              <strong>Dayal Enterprises</strong> (sole proprietorship, registered in Uttar Pradesh, India).
              We collect your workspace email address, encrypted authentication credentials, and—when you connect an
              Instagram Professional account via Meta OAuth—the authorized access token, Instagram business/creator
              account ID, and public Instagram profile metadata.
            </p>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900">2. Meta / Instagram Graph API Permissions &amp; Usage</h2>
            <p className="mt-1">
              Replyza Buzz requests only the official Meta Instagram Graph API permissions required to run your automations:
            </p>
            <ul className="list-disc pl-5 mt-2 space-y-1">
              <li>
                <code>instagram_basic</code>: Read your connected Instagram Professional account ID, username, and media posts/Reels so you can select which posts to automate.
              </li>
              <li>
                <code>instagram_manage_comments</code>: Receive comment webhooks and post automated public replies configured by you.
              </li>
              <li>
                <code>instagram_manage_messages</code>: Send automated direct messages and product links to users who interact with your posts or message your account.
              </li>
            </ul>
            <p className="mt-2">
              This data is used solely to execute user-configured comment-to-DM and DM automations. We never sell, rent,
              or trade your personal or Instagram data to third parties, and we never post unauthorized content.
            </p>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900">3. Token Security &amp; Encryption</h2>
            <p className="mt-1">
              All Meta Graph API access tokens are encrypted at rest using AES-256-GCM authenticated encryption before
              being stored in PostgreSQL. Decryption keys are stored strictly in secure server environment variables
              and are never exposed to the frontend or logged in application traces.
            </p>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900">4. Data Deletion</h2>
            <p className="mt-1">
              You can disconnect your Instagram account or permanently delete your Replyza Buzz account at any time from your
              Account Settings, or request deletion by emailing{" "}
              <a href="mailto:support@replyza.buzz" className="text-indigo-600 underline font-medium">
                support@replyza.buzz
              </a>
              . We also support Meta&apos;s automatic Data Deletion Callback URL. For step-by-step instructions, visit our{" "}
              <Link href="/data-deletion" className="text-indigo-600 underline font-medium">
                User Data Deletion Instructions
              </Link>{" "}
              page.
            </p>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900">5. Contact Us</h2>
            <p className="mt-1">
              If you have any questions about this Privacy Policy or our data practices, contact Dayal Enterprises at{" "}
              <a href="mailto:support@replyza.buzz" className="text-indigo-600 underline font-medium">
                support@replyza.buzz
              </a>
              .
            </p>
          </section>
        </div>

        <div className="border-t border-zinc-100 pt-6 text-[11px] text-zinc-400 flex flex-wrap gap-4">
          <Link href="/terms" className="hover:text-zinc-600">Terms of Service</Link>
          <Link href="/data-deletion" className="hover:text-zinc-600">User Data Deletion</Link>
          <a href="mailto:support@replyza.buzz" className="hover:text-zinc-600">support@replyza.buzz</a>
          <span>&copy; 2026 Replyza Buzz — Operated by Dayal Enterprises.</span>
        </div>
      </div>
    </div>
  );
}
