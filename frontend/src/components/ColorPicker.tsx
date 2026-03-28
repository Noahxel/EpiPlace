import { COLOR_PALETTE } from "../types";

interface ColorPickerProps {
  selected: string;
  onSelect: (color: string) => void;
}

export default function ColorPicker({ selected, onSelect }: ColorPickerProps) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 4,
        padding: 8,
        background: "#1a1a2e",
        borderRadius: 8,
        maxWidth: 200,
      }}
    >
      {COLOR_PALETTE.map((color) => (
        <button
          key={color}
          onClick={() => onSelect(color)}
          title={color}
          style={{
            width: 32,
            height: 32,
            backgroundColor: color,
            border: selected === color ? "3px solid #fff" : "2px solid #333",
            borderRadius: 4,
            cursor: "pointer",
            outline: selected === color ? "2px solid #4488ff" : "none",
            transition: "transform 0.1s",
            transform: selected === color ? "scale(1.15)" : "scale(1)",
          }}
        />
      ))}
    </div>
  );
}
