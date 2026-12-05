import { Phone } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { normalizePhone } from "@/lib/validation";
import type { Customer } from "@/lib/records";

function WhatsAppIcon() {
  return (
    <svg aria-hidden="true" data-icon="inline-start" viewBox="0 0 720 720" fill="currentColor">
      <path d="M360 0C161.18 0 0 161.18 0 360c0 65.41 17.45 126.75 47.94 179.61L0 720l187.02-44.21C238.36 703.97 297.3 720 360 720c198.82 0 360-161.18 360-360S558.82 0 360 0m0 655.52c-60.17 0-116.13-17.98-162.82-48.87L86.69 634.79l30.99-105.61c-33.53-47.93-53.2-106.26-53.2-169.19C64.48 196.78 196.79 64.47 360 64.47s295.52 132.31 295.52 295.52S523.21 655.51 360 655.51Z" />
      <path d="m444.35 407.52 87.1 41.06c4 1.88 6.56 5.94 6.2 10.34-.94 11.46-5.54 34.43-26.13 55.02-58.12 58.12-162.49-7.64-166.74-10.18-25.67-13.79-50.06-32.24-73.19-55.36-23.12-23.12-41.58-47.52-55.37-73.19-2.55-4.24-68.31-108.61-10.18-166.74 20.59-20.59 43.56-25.19 55.02-26.13 4.41-.36 8.46 2.2 10.34 6.2l41.07 87.1c1.94 4.12 1.09 9.02-2.13 12.24l-30.61 30.61c-6.62 6.62-8.56 16.93-4 25.11 11.17 20.03 26.19 39.32 43.59 57.07 17.75 17.4 37.04 32.43 57.07 43.59 8.18 4.56 18.48 2.62 25.11-4l30.61-30.61c3.22-3.22 8.12-4.08 12.24-2.13" />
    </svg>
  );
}

export function ContactActions({
  person,
  showLabels = false,
}: {
  person: Pick<Customer, "name" | "phone">;
  showLabels?: boolean;
}) {
  const phone = normalizePhone(person.phone);
  const unavailable = !phone ? "No valid phone number" : null;
  const size = showLabels ? "sm" : "icon-sm";
  const links = [
    {
      label: "Call",
      name: `Call ${person.name}`,
      href: `tel:${phone ?? ""}`,
      icon: <Phone aria-hidden="true" data-icon="inline-start" />,
    },
    {
      label: "WhatsApp",
      name: `WhatsApp ${person.name}`,
      href: `https://wa.me/${phone?.replace(/\D/g, "") ?? ""}`,
      icon: <WhatsAppIcon />,
    },
  ];

  return (
    <div className="inline-flex shrink-0 items-center gap-1.5" title={unavailable ?? undefined}>
      {links.map(({ label, name, href, icon }) =>
        unavailable ? (
          <Button
            key={label}
            type="button"
            variant="outline"
            size={size}
            disabled
            aria-label={`${name}: ${unavailable}`}
          >
            {icon}
            {showLabels && label}
          </Button>
        ) : (
          <a
            key={label}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline", size })}
            aria-label={name}
            title={name}
          >
            {icon}
            {showLabels && label}
          </a>
        ),
      )}
    </div>
  );
}
