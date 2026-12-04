"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui";
import { getRepositories } from "@/data";

/** Перший запуск → профіль; далі → «Сьогодні». */
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    getRepositories()
      .plans.getActive()
      .then((plan) => router.replace(plan ? "/today" : "/onboarding"));
  }, [router]);
  return <Loading />;
}
