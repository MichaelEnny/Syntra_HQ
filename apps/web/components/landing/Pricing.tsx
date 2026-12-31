import { PRO_PRICE_USD_PER_MONTH, type Plan } from "@repo/shared";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { cn } from "../ui/cn";
import { planFeatures } from "./pricing";
import { Section } from "./Section";

const plans: { plan: Plan; name: string; price: number; blurb: string }[] = [
  { plan: "free", name: "Free", price: 0, blurb: "For trying it on one site." },
  { plan: "pro", name: "Pro", price: PRO_PRICE_USD_PER_MONTH, blurb: "For more projects, messages and your own look." },
];

export function Pricing() {
  return (
    <Section id="pricing" title="Pricing" intro="Start free. Upgrade when you need more.">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {plans.map(({ plan, name, price, blurb }) => (
          <Card
            key={plan}
            data-plan={plan}
            className={cn("landing-reveal flex flex-col gap-6", plan === "pro" && "border-field!")}
          >
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold">{name}</h3>
              <p className="text-sm text-muted">{blurb}</p>
            </div>
            <p>
              <span className="text-4xl font-semibold tracking-tight">{`$${price}`}</span>
              <span className="text-muted"> / month</span>
            </p>
            <ul className="flex flex-1 flex-col gap-2 text-sm">
              {planFeatures(plan).map((feature) => (
                <li key={feature} className="flex gap-2">
                  <span aria-hidden="true" className="text-muted">
                    –
                  </span>
                  {feature}
                </li>
              ))}
            </ul>
            <Button href="/sign-up" variant={plan === "pro" ? "primary" : "secondary"}>
              Start free
            </Button>
          </Card>
        ))}
      </div>
    </Section>
  );
}
