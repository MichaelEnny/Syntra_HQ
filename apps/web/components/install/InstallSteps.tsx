import { INSTALL_STEPS } from "./snippet";

export function InstallSteps() {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
      {INSTALL_STEPS.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
}
