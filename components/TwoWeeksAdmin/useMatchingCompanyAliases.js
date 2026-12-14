import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "firebaseConfig";
import { normalizeOrganizationName } from "./utils";

// The server stores aliases under SHA-256(normalized input), including older records.
export default function useMatchingCompanyAliases(applications) {
  const [records, setRecords] = useState(null);
  const [readError, setReadError] = useState(false);
  const [hashError, setHashError] = useState(false);
  const [keys, setKeys] = useState([]);
  useEffect(() => onSnapshot(collection(db, "twoweeksCompanyAliases"), (snapshot) => {
    setRecords(new Map(snapshot.docs.map((row) => [row.id, row.data()])));
    setReadError(false);
  }, () => { setRecords(null); setReadError(true); }), []);
  useEffect(() => {
    let current = true;
    const names = new Set(applications.map((app) => normalizeOrganizationName(app.identity?.organizationName)).filter(Boolean));
    async function hashNames() {
      const entries = await Promise.all(Array.from(names, async (name) => {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(name));
        const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        return [name, id];
      }));
      if (current) { setKeys(entries); setHashError(false); }
    }
    hashNames().catch(() => { if (current) { setKeys([]); setHashError(true); } });
    return () => { current = false; };
  }, [applications]);
  const aliases = useMemo(() => Object.fromEntries(keys.map(([key, id]) => [key, records?.get(id)])), [records, keys]);
  return { aliases, error: readError || hashError };
}
