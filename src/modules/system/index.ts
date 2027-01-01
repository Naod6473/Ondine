// Module « Système » : l'état du PC d'un coup d'œil (phase Outils IT).
//
// Le Rust (src-tauri/src/modules/system.rs) mesure tout ; ici on affiche :
// trois jauges (processeur, mémoire, disque C:), les infos utiles au support
// (nom du PC, Windows, adresse IP…), puis le détail des disques et des cartes
// réseau. Tant que l'onglet est ouvert, on redemande les mesures toutes les 2 s.

import manifest from "./manifest.json";
import { errorText } from "../../core/log";
import type { IslandModule, ModuleApi, ModuleManifest } from "../../core/module-types";
import { el } from "../../island/dom";
import { pacedInterval } from "../../core/perf";
import { worldClocks } from "./world-clocks";
import { rebootRow, watchReboot } from "./reboot";
import { watchBattery } from "./battery-halo";
import { diskPane } from "./disk-view";
import { CompactRate, rateNodes } from "./net-rate";

interface Disk {
  mount: string;
  label: string;
  totalGb: number;
  freeGb: number;
  removable: boolean;
}

interface Snapshot {
  host: string;
  user: string;
  domain: string;
  os: string;
  osBuild: string;
  uptimeSecs: number;
  cpu: { brand: string; cores: number; usage: number };
  mem: { totalGb: number; usedGb: number };
  disks: Disk[];
  net: { name: string; ips: string[]; mac: string }[];
  battery: { percent: number | null; charging: boolean; plugged: boolean } | null;
  /** Le débit réseau en ce moment (octets par seconde). */
  rate?: { down: number; up: number };
}

// L'onglet se rafraîchit toutes les 2 s (1 s en haute, 5 s en éco) : "systemTab" de src/core/perf.ts.

/** La météo du module Météo (sujet `weather.updated`), s'il est allumé. */
interface WeatherLine {
  icon: string;
  temp: string;
  label: string;
  place: string;
  detail: string;
}
let weather: WeatherLine | null = null;

// Le débit pour la mini-île (réglage netCompact) : « system.net-rate », à chaque mesure du Rust.
const compactRate = new CompactRate();
let lastRate = { down: 0, up: 0 };
const rateDraws = new Set<() => void>();

// « Voir ce qui prend la place » (disk-view.ts) demandé depuis l'alerte ou le
// Lanceur : l'onglet ouvert le prend tout de suite (diskHook), sinon il le
// trouve en s'ouvrant (diskRequest). "" : le disque le plus plein.
let diskRequest: string | null = null;
let diskHook: ((mount: string) => void) | null = null;

function askDisk(api: ModuleApi, mount: string) {
  if (diskHook) diskHook(mount);
  else diskRequest = mount;
  api.openIsland("system");
}

/** Le disque fixe le plus plein (C: à égalité), pour « Voir ce qui prend la place » sans disque précis. */
export function fullestDisk(disks: Disk[]): string {
  const fixed = disks.filter((d) => !d.removable && d.totalGb > 0);
  const free = (d: Disk) => d.freeGb / d.totalGb - (/^c:/i.test(d.mount) ? 0.001 : 0);
  return fixed.sort((a, b) => free(a) - free(b))[0]?.mount ?? "C:\\";
}

/** « 3 j 4 h », « 5 h 12 min », « 7 min ». */
export function uptimeText(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return d > 0 ? `${d} j ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}

/** 0 à 100 → « ok », « warn » ou « bad » (couleur de la jauge). */
function level(pct: number): string {
  return pct >= 90 ? "bad" : pct >= 75 ? "warn" : "ok";
}

const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/** Une jauge ronde : le pourcentage glisse en douceur d'une mesure à l'autre (voir island.css). */
function gauge(label: string, sub: string) {
  const value = el("b", {}, "–");
  const caption = el("small", { class: "muted" }, sub);
  // L'anneau est « évidé » par un masque CSS : le chiffre est posé à côté, par-dessus.
  const ring = el("div", { class: "sys-ring" });
  const node = el("div", { class: "sys-gauge" }, el("div", { class: "sys-dial" }, ring, value), el("span", {}, label), caption);
  return {
    node,
    set(pct: number, text: string, subText: string) {
      ring.style.setProperty("--p", String(Math.max(0, Math.min(100, pct))));
      ring.dataset.level = level(pct);
      value.textContent = text;
      caption.textContent = subText;
    },
  };
}

function line(label: string, value: string, title?: string) {
  return el("div", { class: "sys-line", title: title ?? value }, el("span", { class: "muted" }, label), el("span", {}, value));
}

/** « Météo  🌤️ 21°C · Plutôt dégagé · Lyon » (le détail au survol). */
function weatherLine(w: WeatherLine) {
  return el(
    "div",
    { class: "sys-line", title: w.detail },
    el("span", { class: "muted" }, "Météo"),
    el("span", {}, `${w.icon} ${w.temp} · `, el("span", {}, w.label), " · ", el("span", { "data-no-i18n": true }, w.place)),
  );
}

export const system: IslandModule = {
  manifest: manifest as ModuleManifest,

  setup(api) {
    // La météo arrive par le bus (les modules ne se parlent que comme ça).
    api.on("weather.updated", (msg) => {
      weather = (msg.payload as WeatherLine | null) ?? null;
    });
    api.on("system.disk-low", (msg) => {
      const p = (msg.payload ?? {}) as { mount?: string; freePct?: number; freeGb?: number };
      api.notify({
        title: `Disque ${p.mount ?? ""} presque plein`,
        body: `Il reste ${fmt(p.freeGb ?? 0)} Go (${p.freePct ?? 0} %).`,
        icon: "💽",
        priority: "normal",
        key: `disk-low-${p.mount}`,
        actions: [{ label: "Voir ce qui prend la place", run: () => askDisk(api, p.mount ?? "") }],
      });
    });
    // Le Lanceur (« disque », « place ») : l'analyse du disque le plus plein.
    api.on("system.disk-open", (msg) => askDisk(api, String((msg.payload as { mount?: string } | null)?.mount ?? "")));
    // Le débit pour la mini-île : elle ne le montre que pendant un gros transfert.
    api.on("system.net-rate", (msg) => {
      const p = (msg.payload ?? {}) as { down?: number; up?: number };
      lastRate = { down: Number(p.down) || 0, up: Number(p.up) || 0 };
      const before = compactRate.shown(Date.now());
      const now = compactRate.push(lastRate.down, lastRate.up, Date.now());
      rateDraws.forEach((draw) => draw());
      if (before !== now) api.refreshCompact();
    });
    // La batterie : notifications et halos autour de l'île (battery-halo.ts).
    const stopBattery = watchBattery(api);
    // Redémarrage en attente (reboot.ts) : le rappel doux.
    const stopReboot = watchReboot(api);
    // L'Accueil : la batterie (rien sur un PC fixe), relue toutes les 30 s pendant qu'il est affiché.
    let battery: Snapshot["battery"] = null;
    api.homeCard({
      title: "Batterie",
      icon: "🔋",
      moments: { morning: 30, day: 40, evening: 30 },
      load: async () => {
        battery = await api.invoke<Snapshot["battery"]>("battery").catch(() => null);
      },
      view: () => {
        if (!battery || battery.percent === null) return null;
        const low = !battery.plugged && battery.percent <= Number(api.settings().batteryLowPct ?? 20);
        return {
          value: `${battery.percent} %`,
          sub: battery.charging ? "En charge" : battery.plugged ? "Branché" : "Sur batterie",
          progress: battery.percent / 100,
          urgent: low,
          phrase: low ? `batterie à ${battery.percent} %` : null,
        };
      },
    });
    return () => {
      stopBattery();
      stopReboot();
    };
  },

  views: {
    // La mini-île : « ↓ 4,2 Mo/s · ↑ 85 ko/s » pendant un gros téléchargement
    // ou envoi (réglage netCompact, coupé par défaut).
    compactWhen: (api) => api.settings().netCompact === true && compactRate.shown(Date.now()),
    compact(root) {
      const text = el("span", { class: "sys-rate-text" });
      root.append(el("div", { class: "sys-rate-compact", title: "Débit réseau en ce moment" }, text));
      const draw = () => {
        text.replaceChildren(...rateNodes(lastRate.down, lastRate.up));
      };
      draw();
      rateDraws.add(draw);
      return () => rateDraws.delete(draw);
    },

    expanded(root, api: ModuleApi) {
      const cpu = gauge("Processeur", "");
      const mem = gauge("Mémoire", "");
      const disk = gauge("Disque C:", "");
      const facts = el("div", { class: "sys-facts" });
      const copy = el(
        "button",
        {
          class: "btn small",
          title: "Nom du PC, Windows, IP, MAC, mémoire, disques… à coller dans un ticket",
          onclick: api.handler(async () => {
            try {
              await api.invoke("copy_support");
              api.notify({ title: "Infos copiées pour le support", icon: "📋", priority: "low", key: "system-copied" });
            } catch (err) {
              api.notify({ title: errorText(err), icon: "⚠️", priority: "low", key: "system-error" });
            }
          }),
        },
        "📋 Copier pour le support",
      );
      const details = el("div", { class: "sys-details" });
      // « Préparer un ticket » : le formulaire prend la place du détail.
      let ticketOpen = false;
      // Ce qui est affiché (en texte), pour ne pas tout reconstruire toutes les
      // 2 s quand rien n'a changé (les disques et le réseau bougent rarement).
      let shownFacts = "";
      let shownDetails = "";
      const ticketForm = () => {
        shownDetails = ""; // à la fermeture du formulaire, le détail revient
        const text = el("textarea", { class: "clip-input sys-ticket-text", rows: 4, maxlength: 5000, placeholder: "Que se passe-t-il ? Depuis quand ? Message d'erreur…" }) as HTMLTextAreaElement;
        const withImage = el("input", { type: "checkbox" }) as HTMLInputElement;
        const go = el(
          "button",
          {
            class: "btn small primary",
            onclick: api.handler(async () => {
              try {
                await api.invoke("ticket", { description: text.value, withImage: withImage.checked });
                api.notify({ title: "Ticket prêt", body: "Le dossier est ouvert, et le texte est copié : collez-le dans votre demande.", icon: "🎫", priority: "low", key: "system-ticket" });
                ticketOpen = false;
                void refresh();
              } catch (err) {
                api.notify({ title: errorText(err), icon: "⚠️", priority: "normal", key: "system-error" });
              }
            }),
          },
          "Préparer",
        );
        const cancel = el("button", { class: "btn small", onclick: () => ((ticketOpen = false), void refresh()) }, "Annuler");
        details.replaceChildren(
          el(
            "div",
            { class: "sys-ticket" },
            el("div", { class: "sys-title muted" }, "Préparer un ticket"),
            text,
            el("label", { class: "pw-check" }, withImage, "Joindre l'image copiée (faites d'abord votre capture avec Win+Maj+S)"),
            el("p", { class: "muted tool-note" }, "Un dossier est créé dans Documents\\Ondine\\Tickets avec votre description, les infos du poste et l'image. Rien n'est envoyé."),
            el("div", { class: "btn-row" }, go, cancel),
          ),
        );
        text.focus();
      };
      const ticketBtn = el(
        "button",
        {
          class: "btn small",
          title: "Votre description + les infos du poste (+ une capture) dans un dossier prêt à joindre",
          onclick: () => {
            ticketOpen = true;
            ticketForm();
          },
        },
        "🎫 Préparer un ticket",
      );
      // Horloges du monde (réglage), entre les jauges et le détail : world-clocks.ts.
      const clocks = worldClocks(api);
      // Redémarrage en attente (reboot.ts) : une ligne sous les jauges, cachée sinon.
      const reboot = rebootRow(api);
      // Le débit réseau en direct, sous les infos (mis à jour sur place à chaque mesure).
      const rateValue = el("span", {}, "–");
      const rateRow = el("div", { class: "sys-line sys-rate", title: "Reçu et envoyé en ce moment, toutes cartes réseau réunies" }, el("span", { class: "muted" }, "Débit"), rateValue);
      const sysNode = el("div", { class: "sys", "data-island-fit": "" }, el("div", { class: "sys-top" }, cpu.node, mem.node, disk.node, el("div", { class: "sys-side" }, facts, rateRow, el("div", { class: "btn-row" }, copy, ticketBtn))), reboot.node, clocks.node, details);
      root.append(sysNode);

      let alive = true;
      // « Voir ce qui prend la place » : le panneau du disque prend la place de l'onglet (disk-view.ts).
      let pane: ReturnType<typeof diskPane> | null = null;
      let lastDisks: Disk[] = [];
      const closeDisk = () => {
        pane?.stop();
        pane?.node.remove();
        pane = null;
        sysNode.hidden = false;
        shownDetails = "";
        void refresh();
      };
      const openDisk = (mount: string) => {
        pane?.stop();
        pane?.node.remove();
        pane = diskPane(api, mount || fullestDisk(lastDisks), closeDisk);
        sysNode.hidden = true;
        root.append(pane.node);
      };
      diskHook = openDisk;
      const draw = (s: Snapshot) => {
        lastDisks = s.disks;
        cpu.set(s.cpu.usage, `${Math.round(s.cpu.usage)} %`, `${s.cpu.cores} cœurs`);
        const memPct = s.mem.totalGb ? (s.mem.usedGb / s.mem.totalGb) * 100 : 0;
        mem.set(memPct, `${Math.round(memPct)} %`, `${fmt(s.mem.usedGb)} / ${fmt(s.mem.totalGb)} Go`);
        const c = s.disks.find((d) => /^c:/i.test(d.mount)) ?? s.disks[0];
        if (c) {
          const used = c.totalGb ? ((c.totalGb - c.freeGb) / c.totalGb) * 100 : 0;
          disk.set(used, `${Math.round(used)} %`, `${fmt(c.freeGb)} Go libres`);
        }

        rateRow.hidden = !s.rate;
        if (s.rate) rateValue.replaceChildren(...rateNodes(s.rate.down, s.rate.up));

        const ip = s.net.flatMap((n) => n.ips.filter((x) => !x.includes(":")).map((x) => `${x} (${n.name})`))[0] ?? "aucune";
        const bat = s.battery
          ? `${s.battery.percent ?? "?"} %${s.battery.charging ? " · en charge" : s.battery.plugged ? " · branché" : ""}`
          : null;
        const factsKey = JSON.stringify([s.host, s.domain, s.user, s.os, s.osBuild, uptimeText(s.uptimeSecs), ip, bat, weather]);
        if (factsKey !== shownFacts) {
          shownFacts = factsKey;
          facts.replaceChildren(
            line("PC", s.host || "?", `${s.domain}\\${s.user}`),
            line("Windows", s.os || "?", s.osBuild ? `build ${s.osBuild}` : undefined),
            line("Allumé depuis", uptimeText(s.uptimeSecs)),
            line("IP", ip),
            bat ? line("Batterie", bat) : "",
            weather ? weatherLine(weather) : "",
          );
        }

        if (ticketOpen) return;
        const detailsKey = JSON.stringify([s.disks, s.net, s.cpu.brand]);
        if (detailsKey === shownDetails) return;
        shownDetails = detailsKey;
        details.replaceChildren(
          el("div", { class: "sys-title muted" }, "Disques"),
          ...s.disks.map((d) => {
            const used = d.totalGb ? ((d.totalGb - d.freeGb) / d.totalGb) * 100 : 0;
            const bar = el("i", {});
            bar.style.setProperty("--v", `${used}%`);
            return el(
              "div",
              { class: "sys-disk lookable", "data-level": level(used) },
              el("span", {}, `${d.removable ? "🔌" : "💽"} ${d.mount}${d.label ? ` ${d.label}` : ""}`),
              el("span", { class: "sys-bar" }, bar),
              el("span", { class: "muted" }, `${fmt(d.freeGb)} Go libres / ${fmt(d.totalGb)}`),
              el("button", { class: "btn small sys-disk-look", title: "Voir ce qui prend la place", onclick: () => openDisk(d.mount) }, "🔍"),
            );
          }),
          el("div", { class: "sys-title muted" }, "Réseau"),
          ...(s.net.length
            ? s.net.map((n) => el("div", { class: "sys-net" }, el("b", {}, n.name), el("span", {}, n.ips.join(" · ")), el("span", { class: "muted" }, `MAC ${n.mac}`)))
            : [el("div", { class: "muted" }, "Aucune carte réseau connectée.")]),
          el("div", { class: "sys-title muted" }, "Processeur"),
          el("div", { class: "muted" }, s.cpu.brand || "?"),
        );
      };

      const refresh = async () => {
        if (pane) return; // le panneau du disque est ouvert : l'onglet attend
        try {
          const s = await api.invoke<Snapshot>("snapshot");
          if (alive) draw(s);
        } catch {
          // hors de l'appli (navigateur) : on garde l'affichage
        }
      };
      void refresh();
      if (diskRequest !== null) {
        const mount = diskRequest;
        diskRequest = null;
        // Sans disque précis, on attend la première mesure pour choisir le plus plein.
        if (mount) openDisk(mount);
        else void api.invoke<Snapshot>("snapshot").then((s) => alive && openDisk(fullestDisk(s.disks)), () => alive && openDisk(""));
      }
      const stopTimer = pacedInterval(() => void refresh(), "systemTab", true);
      return () => {
        alive = false;
        if (diskHook === openDisk) diskHook = null;
        pane?.stop();
        stopTimer();
        clocks.stop();
        reboot.stop();
      };
    },
  },
};
