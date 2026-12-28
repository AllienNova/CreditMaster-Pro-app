"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";

// Only channels that exist. (This listed a live chat and a "1-800-FynvitaREDIT"
// phone line that do not exist, and the form below "sent" nothing.)
const SUPPORT_EMAIL = "support@fynvita.com";

const contactMethods = [
  {
    icon: "envelope",
    title: "Email Support",
    description: "Write to us from your own email app.",
    action: SUPPORT_EMAIL,
  },
];

const topics = [
  "General Question",
  "Technical Issue",
  "Billing Question",
  "Dispute Help",
  "Account Access",
  "Feature Request",
  "Other",
];

export default function FynvitaContactPage() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    topic: "",
    message: "",
  });
  const [submitted, setSubmitted] = useState(false);

  // Opens the visitor's email app with the message filled in. Honest about
  // what happens: nothing is sent until they press Send there.
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = `[${formData.topic || "Support"}] from ${formData.name}`;
    const body = `${formData.message}\n\n— ${formData.name} (${formData.email})`;
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div className="max-w-2xl mx-auto text-center py-12">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
          Finish in your email app
        </h2>
        <p className="text-gray-600 dark:text-slate-300 mb-8">
          We opened your email app with your message ready to send. If it
          didn&apos;t open, email us at {SUPPORT_EMAIL}.
        </p>
        <button
          type="button"
          onClick={() => setSubmitted(false)}
          className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition"
        >
          Back to the form
        </button>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
        Contact us
      </h2>

      {/* Fynvita Contact Methods */}
      <div className="grid md:grid-cols-1 max-w-md mx-auto gap-6 mb-12">
        {contactMethods.map((method) => (
          <div
            key={method.title}
            className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-slate-700 text-center"
          >
            <Icon name={method.icon} className="text-4xl mb-4 inline-block" />
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
              {method.title}
            </h3>
            <p className="text-gray-500 dark:text-slate-400 text-sm mb-2">
              {method.description}
            </p>
            <a href={`mailto:${method.action}`} className="text-emerald-700 dark:text-emerald-400 font-medium underline">
              {method.action}
            </a>
          </div>
        ))}
      </div>

      {/* Fynvita Contact Form */}
      <div className="max-w-2xl mx-auto">
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-8">
          <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">
            Write a message
          </h3>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="contact-name" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
                  Your Name
                </label>
                <input id="contact-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white text-gray-900 dark:bg-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>
              <div>
                <label htmlFor="contact-email" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
                  Email Address
                </label>
                <input id="contact-email"
                  type="email"
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white text-gray-900 dark:bg-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="contact-topic" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
                Topic
              </label>
              <select id="contact-topic"
                value={formData.topic}
                onChange={(e) =>
                  setFormData({ ...formData, topic: e.target.value })
                }
                className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white text-gray-900 dark:bg-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                required
              >
                <option value="">Select a topic</option>
                {topics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="contact-message" className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1">
                Message
              </label>
              <textarea id="contact-message"
                value={formData.message}
                onChange={(e) =>
                  setFormData({ ...formData, message: e.target.value })
                }
                rows={5}
                className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-white text-gray-900 dark:bg-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                placeholder="How can we help you?"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full px-6 py-3 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700 transition"
            >
              Write email
            </button>
          </form>
        </div>

        {/* FAQ Link */}
        <div className="mt-8 text-center">
          <p className="text-gray-500 dark:text-slate-400">
            Looking for a quick answer? Read the{" "}
            <a
              href="/help"
              className="text-emerald-700 underline dark:text-emerald-300"
            >
              common questions
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
