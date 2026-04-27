import { useEffect } from "react";

import type { SubstrateSpace } from "@/lib/types";
import { useWorkspaceStore } from "@/stores/workspace-store";

interface ThemeSeed {
  corpusId: string;
  label: string;
  space: SubstrateSpace;
  interpretation: string;
  componentIds: string[];
  argumentIds: string[];
}

const SEEDS: ThemeSeed[] = [
  {
    corpusId: "05bd1255-b771-4f61-9a31-e42ebf74d8d6",
    label: "Bleeding harm",
    space: "qualifiers",
    interpretation:
      "Bleeding harm is aspirin's counter-force to its CVD benefit: it rises with age and, in older, lower-CV-risk, or higher-bleeding-risk adults, erodes or reverses net benefit — the scope the recommendation carves out.",
    componentIds: [
      "a432dd55-3d90-4a67-96fa-bf0d214d75e9",
      "98e72aa2-d2ef-4c5a-bfcb-8adbdef36d2c",
      "bf236c5e-eaa3-4ac5-a7af-c59a082e220f",
      "4e00be00-aa65-4d64-b563-963a55a39ddd",
      "d703428b-dfda-4ee1-b0f5-e1b3c72884e7",
      "3dc24823-698b-45e9-916f-913a8a92bbe0",
      "7f9c016b-5385-4830-ba44-5ee634764b73",
      "77a92549-8145-407e-bb37-bdbe75659cae",
      "3c0a6416-ed16-442c-8431-f181e5db5baa",
      "cab2ba58-0526-4351-88b0-87eee4c76912",
      "f1b12354-3e5e-44a3-bd1c-5d96ef6453ec",
      "a782d61d-8799-4006-adf6-e24b784bd8af",
      "359b484c-4a52-4020-ade7-4774e9ccf652",
      "fee5be2d-ff3d-4d10-9bf2-bdd6edb07551",
      "9c7c17dc-ddd1-4bf4-83d0-365c425465a3",
      "3e81e05e-f1d9-4069-ae34-c7db457fbf2c",
      "e712d83e-f9e2-4ec3-9f21-f3f089bfbea1",
      "0f6680c6-6bc6-4b33-bb20-abd2c20042d2",
      "424fb1dd-6ed4-467f-8629-7cbd954ae94f",
      "bc1d76e2-64aa-4ac2-a31e-89df9beb31cb",
      "3bd38fd3-2164-4453-83c3-ed2a2cc3a793",
      "1cf2d90d-d844-4c58-8567-4f20cdb010a3",
      "22123cb7-662f-489f-abe1-2e18f7238218",
      "e465495d-78a9-4b6d-8782-b2d6aad4783c",
    ],
    argumentIds: [
      "13bc48bd-adca-4797-a718-a6e50943da64",
      "1dd174ff-143f-4284-a4f0-d020a7e052cc",
      "1e3237db-3d49-46a1-a99f-8d7520787b3a",
      "2522d61d-f7d0-4050-a7db-80132421fe9b",
      "28e4cd7a-cd54-4b1f-b93d-e0df41deb694",
      "4424ceff-07a1-49ee-b287-5278e2658d5d",
      "468f6abf-fc9f-4069-b745-65ad415e5348",
      "4a90b023-747a-417c-b532-9126a9071194",
      "4b481e08-92ba-419c-9e19-61ec623d0c22",
      "597caec2-b576-424e-a212-af37842e73f5",
      "615e5415-3826-4b53-a191-76e2acd501b3",
      "6e1c60a9-d4bc-4ee0-9997-0e1a7672c647",
      "857a6580-6d47-4090-b6e0-c2040fb98c55",
      "938221b7-0f06-4f3a-add5-1c70ddbf4b7e",
      "b7c9ac9a-5377-4d9c-bf40-fdaf32d4c078",
      "c6723225-570b-468b-af83-b1fef63a5a59",
      "c8c30525-48f6-459e-a063-025d1c9234ec",
      "d12b04ae-4cfa-4593-89e6-a138de1717f0",
      "d9567589-adc0-4b19-be2f-b39c1a09c073",
      "dd14d43f-8373-49f7-8526-1a58eb2dc8a6",
      "eb4e7536-79bf-4a39-9cbc-c1e4bfa90ad8",
      "f1350bf4-170d-47a1-b25b-5b6a4fb1492d",
      "f5f5e92d-f5b5-43c6-be5b-b76cc40933a9",
    ],
  },
];

export function useDevSeedThemes(corpusId: string): void {
  useEffect(() => {
    const store = useWorkspaceStore.getState();
    for (const seed of SEEDS) {
      if (seed.corpusId !== corpusId) continue;
      const groups = store.workspaces[corpusId]?.groups ?? [];
      if (groups.some((group) => group.label === seed.label)) continue;
      const id = store.createGroup(corpusId, {
        label: seed.label,
        space: seed.space,
        componentIds: seed.componentIds,
        argumentIds: seed.argumentIds,
      });
      store.setGroupInterpretation(corpusId, id, seed.interpretation);
    }
  }, [corpusId]);
}
