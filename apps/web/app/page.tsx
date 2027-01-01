import type { Metadata } from "next";
import { APP_NAME } from "@repo/shared";
import { Demo } from "../components/landing/Demo";
import { Footer } from "../components/landing/Footer";
import { Header } from "../components/landing/Header";
import { Hero } from "../components/landing/Hero";
import { HowItWorks } from "../components/landing/HowItWorks";
import { LandingWidget, landingWidgetKey } from "../components/landing/LandingWidget";
import { Install } from "../components/landing/Install";
import { Pricing } from "../components/landing/Pricing";
import "../components/landing/landing.css";

const description = `${APP_NAME} is an AI support chat for any website. Add your product info as text or PDF, paste one script tag, and it answers visitor questions.`;

export const metadata: Metadata = {
  title: `${APP_NAME} · AI support chat for any website`,
  description,
  openGraph: { title: APP_NAME, description, type: "website" },
  twitter: { card: "summary", title: APP_NAME, description },
};

/**
 * `/` stays static (served from the CDN) and is regenerated on the server at most every
 * 5 minutes. LANDING_WIDGET_KEY is read on the server when the page renders (not
 * NEXT_PUBLIC_, so it's never inlined into a bundle), so each environment sets its own
 * key and a change shows within 5 minutes.
 */
export const revalidate = 300;

export default function HomePage() {
  const widgetKey = landingWidgetKey(process.env.LANDING_WIDGET_KEY);
  return (
    <div data-theme="dark" className="min-h-screen overflow-x-clip">
      <Header />
      <main>
        <Hero />
        <HowItWorks />
        <Demo live={widgetKey !== null} />
        <Pricing />
        <Install />
      </main>
      <Footer />
      <LandingWidget widgetKey={widgetKey} />
    </div>
  );
}
