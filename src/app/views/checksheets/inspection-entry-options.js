const valueTypes = ["fixed", "free_text", "number", "jig_no_check"];
const maximumDecimal = 79228162514264337593543950335n;

export const MAX_CALCULATION_DECIMAL_PLACES = 10;
export const INSPECTION_CALCULATIONS = [
  { value: "average", label: "Average" },
  { value: "sum", label: "Sum" },
  { value: "minimum", label: "Minimum" },
  { value: "maximum", label: "Maximum" }
];

export const inspectionOptionKey = (label) => String(label ?? "").trim().toUpperCase();

export function parseInspectionEntryOptions(json) {
  try {
    const options = JSON.parse(json);
    if (!Array.isArray(options)) return [];

    const seen = new Set();
    return options.flatMap((option) => {
      const label = String(typeof option === "string" ? option : option?.label ?? "").trim();
      const key = inspectionOptionKey(label);
      if (!key || seen.has(key)) return [];
      seen.add(key);

      const valueType = valueTypes.includes(option?.valueType) ? option.valueType : "free_text";
      const calculation = option?.calculation;
      return [{
        label,
        valueType,
        ...(calculation ? { calculation: { decimalPlaces: 2, ...calculation } } : {})
      }];
    });
  } catch {
    return [];
  }
}

export function calculateInspectionResult(calculation, readSource) {
  const { operation, sourceLabels, decimalPlaces } = calculation;
  if (!sourceLabels?.length || !Number.isInteger(decimalPlaces) ||
      decimalPlaces < 0 || decimalPlaces > MAX_CALCULATION_DECIMAL_PLACES) return "";

  const values = [];
  for (const label of sourceLabels) {
    const reading = String(readSource(label) ?? "").trim();
    if (reading.length > 4000 || !/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(reading)) return "";
    const [whole, fraction = ""] = reading.split(".");
    const digits = BigInt(whole + fraction);
    const scale = fraction.length;
    if (digits / (10n ** BigInt(scale)) > maximumDecimal) return "";
    values.push({ digits, scale });
  }

  // Match the server's decimal arithmetic and round once, at the requested precision.
  const commonScale = Math.max(...values.map(({ scale }) => scale));
  const integers = values.map(({ digits, scale }) => digits * 10n ** BigInt(commonScale - scale));
  let result;
  if (operation === "minimum") {
    result = integers.reduce((smallest, value) => value < smallest ? value : smallest);
  } else if (operation === "maximum") {
    result = integers.reduce((largest, value) => value > largest ? value : largest);
  } else {
    result = integers.reduce((sum, value) => sum + value, 0n);
  }
  const divisor = 10n ** BigInt(commonScale) * BigInt(operation === "average" ? integers.length : 1);
  const numerator = result * 10n ** BigInt(decimalPlaces);
  const rounded = numerator / divisor + (numerator % divisor * 2n >= divisor ? 1n : 0n);
  const digits = rounded.toString().padStart(decimalPlaces + 1, "0");
  return decimalPlaces ? `${digits.slice(0, -decimalPlaces)}.${digits.slice(-decimalPlaces)}` : digits;
}
