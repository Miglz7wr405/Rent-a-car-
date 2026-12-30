export const whole = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 0, useGrouping: "always" });
export const money = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
export const signed = (value, format) => {
  const text = format.format(Math.abs(value));
  return /[1-9]/.test(text) ? `${value > 0 ? "+" : "−"}${text}` : text;
};
export const percent = (share, digits = 1) => `${(share * 100).toFixed(digits).replace(".", ",")}%`;
export const at = (target) => `${target.toFixed(2)}x`;
