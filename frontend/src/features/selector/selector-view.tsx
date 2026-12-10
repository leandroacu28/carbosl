"use client";

import { useRef } from "react";

import { PageEyebrow } from "@/components/page-eyebrow";
import {
  hasFilters,
  type SelectorFilters,
  type SelectorPaging,
} from "./selector-filters";
import { SelectorPanel } from "./selector-panel";
import { SelectorResults } from "./selector-results";
import { useSelector } from "./use-selector";

/**
 * Product selector for the technical advisor: the interview data on the
 * left, the products that qualify on the right.
 */
export function SelectorView({
  initialFilters,
  initialPaging,
}: {
  initialFilters: SelectorFilters;
  initialPaging?: SelectorPaging;
}) {
  const state = useSelector(initialFilters, initialPaging);
  const resultsRef = useRef<HTMLElement>(null);

  // The pager is below the list, so the next page is read from the top.
  function goToPage(page: number) {
    state.goToPage(page);
    const section = resultsRef.current;
    section?.focus({ preventScroll: true });
    section?.scrollIntoView?.({ block: "start" });
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <PageEyebrow section="/catalogo/selector" className="mb-0" />
        <h1 className="text-2xl font-semibold tracking-tight">
          Selector de productos
        </h1>
        <p className="text-sm text-muted-foreground">
          Cargue los datos del pedido para ver qué productos cumplen.
        </p>
      </div>
      <div className="mt-4 grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        {/*
          On large screens the panel stays in view with its own scroll, so
          the results remain visible while going through the filters. The
          app header is not sticky, so the offset is the page padding; the
          side padding keeps focus rings from being clipped.
        */}
        <aside
          aria-label="Filtros del selector"
          className="lg:sticky lg:top-6 lg:-mx-1 lg:max-h-[calc(100svh-3rem)] lg:self-start lg:overflow-y-auto lg:px-1"
        >
          <SelectorPanel
            filters={state.filters}
            facets={state.result?.facets ?? null}
            change={state.change}
            onClear={state.reset}
            total={state.result?.total ?? null}
          />
        </aside>
        <section
          ref={resultsRef}
          id="selector-results"
          aria-label="Resultados del selector"
          // Focusable from script only, to move there on a page change.
          tabIndex={-1}
          className="scroll-mt-4 focus:outline-none"
        >
          <SelectorResults
            state={state}
            filtered={hasFilters(state.filters)}
            onPage={goToPage}
          />
        </section>
      </div>
    </>
  );
}
