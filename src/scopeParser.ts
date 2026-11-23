export interface Draft {
  title: string;
  priority: number | null;
  kind: "new" | "adjustment" | "based_on" | "linked";
  job: number | null;
  folder: boolean;
}

export function manualItem(): Draft {
  return {title: "", priority: null, kind: "new", job: null, folder: true};
}

// Each non-empty line is a candidate. Priority-only lines apply to following rows.
// Leave the original input untouched; recognition never selects a previous job.
export function parseScope(source: string): Draft[] {
  const items: Draft[] = [];
  let inherited: number | null = null;
  for (const raw of source.split(/\r?\n/)) {
    let title = raw.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/u, "");
    if (!title) continue;
    const prefix = title.match(/^(?:[^:–—]{1,50}\s+[–—]\s+)?(?:prioridad\s*|p\s*)([1-9]\d?|alta|media|baja)(?=$|[\s:–—-])[\s:–—-]*/iu);
    let priority: number | null = inherited;
    if (prefix) {
      const levels: Record<string,number> = { alta:1, media:2, baja:3 };
      priority = levels[prefix[1].toLowerCase()] ?? Number(prefix[1]);
      title = title.slice(prefix[0].length).trim();
      if (!title) { inherited = priority; continue; }
    }
    const revision = /^(?:ajustes?|revisi[oó]n|correcci[oó]n|actualizaci[oó]n)\b/iu.test(title);
    items.push({title, priority, kind: revision ? "adjustment" : "new", job:null, folder:true});
  }
  return items;
}
