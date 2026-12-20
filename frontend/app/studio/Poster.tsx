import { useVehicleFile } from "./Vehicle";

// Static render of the selected GLB for browsers without WebGL.
export default function Poster() {
  const file = useVehicleFile();
  return (
    <div
      className="poster"
      aria-hidden="true"
      style={{
        aspectRatio: "16 / 9",
        background: `url("/previews/${file}.webp") center / cover no-repeat`,
      }}
    />
  );
}
