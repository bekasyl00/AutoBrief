import "@fontsource-variable/manrope";
import "@fontsource-variable/onest";
import "@fontsource-variable/sofia-sans-extra-condensed";
import "./styles.css";
export const metadata = {
  title: "AutoBrief — Второе мнение по смете",
  description: "Проверьте смету на ремонт автомобиля с независимым механиком.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
