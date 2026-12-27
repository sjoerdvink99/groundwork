import { KindMark } from "@/components/KindMark";
import { ComponentMark } from "./ComponentMark";
import { useReader, useVisibleComponents } from "./context";

export function Readings({ componentIds }: { componentIds: string[] }) {
  const { colorOf } = useReader();
  const components = useVisibleComponents(componentIds);
  if (components.length === 0) return null;
  return (
    <ul className="space-y-1.5 border-t px-3 py-2.5 text-[12px] leading-relaxed">
      {components.map((component) => (
        <li key={component.id} className="flex gap-2">
          <KindMark
            type={component.component_type}
            color={colorOf(component)}
            size={12}
            className="mt-1"
          />
          <span>
            <ComponentMark components={[component]}>{component.text}</ComponentMark>
          </span>
        </li>
      ))}
    </ul>
  );
}
