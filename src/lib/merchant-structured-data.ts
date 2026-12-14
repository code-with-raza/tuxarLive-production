import { DELIVERY_COUNTRIES, DELIVERY_OPTIONS } from "@/lib/delivery";

export const merchantReturnPolicy = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: DELIVERY_COUNTRIES.map(({ code }) => code),
  returnPolicyCountry: "IT",
  returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  merchantReturnDays: 15,
  returnMethod: "https://schema.org/ReturnByMail",
  returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
  itemDefectReturnFees: "https://schema.org/FreeReturn",
};

export const merchantShippingService = DELIVERY_OPTIONS.some(({ pricePence }) => pricePence === 0)
  ? {
      "@type": "ShippingService",
      name: "Tuxar free delivery",
      fulfillmentType: "https://schema.org/FulfillmentTypeDelivery",
      shippingConditions: DELIVERY_COUNTRIES.map(({ code }) => ({
        "@type": "ShippingConditions",
        shippingDestination: { "@type": "DefinedRegion", addressCountry: code },
        shippingRate: { "@type": "MonetaryAmount", value: 0, currency: code === "GB" ? "GBP" : "EUR" },
      })),
    }
  : undefined;
