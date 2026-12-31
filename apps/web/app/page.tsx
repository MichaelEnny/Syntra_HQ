import type { Metadata } from "next";
import { APP_NAME } from "@repo/shared";
import { Demo } from "../components/landing/Demo";
import { Footer } from "../components/landing/Footer";
import { Header } from "../components/landing/Header";
import { Hero } from "../components/landing/Hero";
import { HowItWorks } from "../components/landing/HowItWorks";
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

export default function HomePage() {
  return (
    <div data-theme="dark" className="min-h-screen overflow-x-clip">
      <Header />
      <main>
        <Hero />
        <HowItWorks />
        <Demo />
        <Pricing />
        <Install />
      </main>
      <Footer />
    </div>
  );
}
