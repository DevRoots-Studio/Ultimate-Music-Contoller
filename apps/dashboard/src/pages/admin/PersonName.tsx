import { usePerson } from "../../lib/data";

/** The name behind an ID, or the ID until it is known. */
export function PersonName({ id }: { id: string }) {
  const { data } = usePerson(id);
  return <span title={id}>{data?.name ?? id}</span>;
}
