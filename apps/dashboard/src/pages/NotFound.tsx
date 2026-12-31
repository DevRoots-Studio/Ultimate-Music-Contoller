import { MapPinOff } from "lucide-react";
import { ButtonLink, Empty } from "../ui/basics";

export const NotFound = () => (
  <Empty
    icon={MapPinOff}
    title="There is no page here"
    action={<ButtonLink to="/">Go to my bots</ButtonLink>}
  >
    <title>Not found · Ultimate Music Controller</title>
    The address may be old, or you may not have access.
  </Empty>
);
