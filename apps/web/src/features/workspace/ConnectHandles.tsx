import { Handle, Position } from "@xyflow/react";

export function ConnectHandles({ color }: { color: string }) {
  return (
    <>
      <Handle
        type="target"
        position={Position.Left}
        className="gw-conn gw-conn-in"
        title="Drag to connect, or drop a connection here"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="gw-conn gw-conn-out"
        style={{ background: color }}
        title="Drag to connect, or drop a connection here"
      />
    </>
  );
}
