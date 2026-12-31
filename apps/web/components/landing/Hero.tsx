import { APP_NAME } from "@repo/shared";
import { Button } from "../ui/Button";

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="px-4 pt-24 pb-16 sm:px-6 sm:pt-32">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
        <p className="landing-enter text-sm font-medium text-muted">AI support chat for any website</p>
        <h1
          id="hero-title"
          className="landing-enter landing-delay-1 text-4xl font-semibold tracking-tight text-balance sm:text-6xl"
        >
          Answer your visitors’ questions from your own product info
        </h1>
        <p className="landing-enter landing-delay-2 max-w-xl text-lg text-muted text-pretty">
          Add your product info as text or a PDF, paste one script tag into your site, and{" "}
          {APP_NAME} answers visitor questions from it.
        </p>
        <div className="landing-enter landing-delay-3 flex flex-wrap justify-center gap-3">
          <Button href="/sign-up">Start free</Button>
          <Button href="#how-it-works" variant="secondary">
            See how it works
          </Button>
        </div>
      </div>
    </section>
  );
}
