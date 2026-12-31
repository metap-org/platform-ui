import { useEffect } from "react";
import { Spinner } from "@metap/ui";
import { isLeaving } from "../auth/AuthContext";

/** Goes on at another address. In a workspace the pages about the account itself are at the accounts service. */
export function GoTo({ url }: { url: string }) {
  useEffect(() => {
    if (!isLeaving()) window.location.replace(url);
  }, [url]);
  return <Waiting />;
}

export function Waiting() {
  return (
    <div className="flex justify-center p-10">
      <Spinner />
    </div>
  );
}
