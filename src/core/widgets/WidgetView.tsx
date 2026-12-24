import type { WidgetDefinition, WidgetProps } from "./types";
import { WidgetIdContext } from "./widgetId";

/** Un widget disegnato a una taglia: dashboard, telefono e anteprima del catalogo passano tutti da qui. */
function WidgetView({ widget, w, h }: { widget: WidgetDefinition } & WidgetProps) {
  const Component = widget.component;
  return (
    <WidgetIdContext value={widget.id}>
      <Component w={w} h={h} />
    </WidgetIdContext>
  );
}

export default WidgetView;
