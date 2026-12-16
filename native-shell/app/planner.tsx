import { PlanBuilder } from '@/src/components/plan-builder';
import { useEchooLocation } from '@/src/providers/location-provider';
import { supportsCompanion } from '@/src/services/outing-draft';
import { useLocalSearchParams } from "expo-router";
import { useAuth } from "@/src/providers/auth-provider";
import { OutingScreen } from "@/src/components/outing-screen";
import { CompanionScreen } from "@/src/components/companion-screen";

export default function PlannerScreen() {
  const params = useLocalSearchParams<{
    quickPlan?: string;
    prompt?: string;
    mode?: string;
    anchor?: string;
  }>();
  const { user } = useAuth();
  const { location } = useEchooLocation();
  if (params.quickPlan)
    return (
      <OutingScreen
        key={`${user?.id || "guest"}:${params.quickPlan}`}
        userId={user?.id}
        initial={params.quickPlan}
      />
    );
  const scope = JSON.stringify([user?.id, location.city, location.market?.country, location.market?.region]);
  if (!(params.mode === 'suggest' || params.prompt) || !supportsCompanion(location))
    return <PlanBuilder key={scope} anchor={params.anchor} />;
  return (
    <CompanionScreen key={user?.id || "guest"} initialPrompt={params.prompt} />
  );
}
