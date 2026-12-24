"use client";

import { Component, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  lang: "en" | "ar";
  onBack?: () => void;
};

export class ViewBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { children, lang, onBack } = this.props;
    if (!this.state.failed) return children;

    const ar = lang === "ar";
    return (
      <section lang={lang} dir={ar ? "rtl" : "ltr"}
        className="mx-auto my-8 max-w-md rounded-2xl border border-accent-primary/30 bg-surface p-6 text-foreground">
        <p role="alert" className="mb-4 font-semibold">
          {ar ? "تعذّر عرض المحتوى." : "This view couldn’t load."}
        </p>
        <button type="button" className="rounded-xl bg-accent-primary px-4 py-3 font-bold text-background"
          onClick={() => this.setState({ failed: false })}>
          {ar ? "إعادة المحاولة" : "Try again"}
        </button>
        {onBack && (
          <button type="button" className="px-4 py-3 font-semibold text-accent-primary" onClick={onBack}>
            {ar ? "رجوع" : "Back"}
          </button>
        )}
      </section>
    );
  }
}
