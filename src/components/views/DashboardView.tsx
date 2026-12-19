"use client";

import { CharacterCard } from "@/components/dashboard/CharacterCard";
import { DailyTasks } from "@/components/dashboard/DailyTasks";
import { PomodoroTimer } from "@/components/dashboard/PomodoroTimer";

export function DashboardView() {
  return (
    <div className="space-y-5 animate-float-in">
      <CharacterCard />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <PomodoroTimer />
        </div>
        <div className="lg:col-span-5">
          <DailyTasks />
        </div>
      </div>
    </div>
  );
}
