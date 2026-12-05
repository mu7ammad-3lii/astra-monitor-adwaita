# Astra Monitor

> **Fork Notice:** UI-refreshed fork of [AstraExt/astra-monitor](https://github.com/AstraExt/astra-monitor) by **Lju** (GPL-3.0-or-later).
>
> **What changed:** Modern GNOME/Libadwaita UI — rounded section cards (`12px`), rounded clipped history graphs, cleaner upright typography, pill footer buttons, and flat inline Preferences controls with theme-adaptive accents.
>
> **Tested on:** Ubuntu 26.04 with GNOME Shell 50.1 (Wayland).
>
> ```bash
> sudo apt install gir1.2-gtop-2.0 nethogs iotop intel-gpu-tools
> sudo setcap cap_perfmon+ep /usr/bin/intel_gpu_top   # optional: GPU counters without root
> ```

A customizable, performance-focused monitoring extension for the GNOME top bar: CPU, GPU, RAM, disk, network, and sensors.

- **Comprehensive monitoring** — detailed metrics in the top bar; hover any resource for deeper info.
- **Customizable interface** — choose what to monitor and how it's displayed.
- **Optimized performance** — resources are queried and rendered only when needed.
- **Real-time updates** — preference changes apply instantly, no restart required.

See [COMPARISON.md](./COMPARISON.md) for benchmarks vs similar projects.

### Screenshots

<p align="center">
    <img src="./screenshots/cpu-menu.png" height="360px" alt="CPU Menu" />
    <img src="./screenshots/memory-menu.png" height="360px" alt="Memory Menu" />
    <img src="./screenshots/storage-menu.png" height="360px" alt="Storage Menu" />
    <img src="./screenshots/network-menu.png" height="360px" alt="Network Menu" />
</p>

## Installation

Requires GNOME 45+. Install via the **GNOME Extensions Manager**, the [GNOME Shell Extensions site](https://extensions.gnome.org/) (search "Astra Monitor"), or on NixOS:

```nix
environment.systemPackages = with pkgs; [ gnomeExtensions.astra-monitor ];
```

## Requirements

Works out of the box. Optional dependencies unlock extra data and are listed in Preferences.

- **Libgtop** — alternative data source (`gir1.2-gtop-2.0` on Ubuntu; `libgtop2-devel`, `libgtop`, `libgtop-devel` elsewhere).
- **Nethogs** — per-process network I/O. Allow via on-demand prompt or permanently:
  ```bash
  sudo setcap cap_net_admin,cap_net_raw=ep $(which nethogs)
  ```
- **AMD GPUs** — [amdgpu_top](https://github.com/Umio-Yasuno/amdgpu_top).
- **NVIDIA GPUs** — `nvidia-smi` (bundled with proprietary drivers).
- **Intel GPUs** — basic data works via `i915`; install `intel-gpu-tools` and grant counters:
  ```bash
  sudo setcap cap_perfmon=ep $(which intel_gpu_top)
  ```
  _Limitations:_ `xe`-driver GPUs (Lunar Lake, Battlemage) unsupported; integrated-GPU memory is an estimate; discrete GPU memory/temp/power not yet shown.

## Usage

Configure everything from the GNOME Extensions tool — running or installed, no restart needed.

## Building & Testing

Written in TypeScript using the [GNOME Shell Extension API](https://gjs.guide/). Install dependencies with `npm install` (or `yarn`).

Scripts (run from the repo root):

| Script | Purpose |
| --- | --- |
| `./compile.sh` | Compile TypeScript into `dist/` |
| `./schemas.sh` | Compile GSettings schemas |
| `./i18n.sh` | Build translation files |
| `./pack.sh` | Pack into a distributable zip |
| `./test.sh` | Run in an isolated GNOME Shell test session |
| `./ego.sh` | Build, pack, and validate for extensions.gnome.org |

## Translations

Available in English, German, Czech, and Russian. To add one: fork, edit/create `po/<lang>.po`, run `./i18n.sh`, test with `./test.sh` or `./pack.sh`, then open a PR.

## Contributing

Bug reports, feature requests, and pull requests are welcome via GitHub.

## Licensing

GPL-3.0 — free to run, study, share, and modify.

## Donations

Support development via [Buy Me a Coffee](https://www.buymeacoffee.com/astra.ext), [Patreon](https://www.patreon.com/AstraExt), or [Ko-Fi](https://ko-fi.com/astraext).

## Acknowledgments

Inspired by [iStat Menus](https://bjango.com/mac/istatmenus/) and [TopHat](https://github.com/fflewddur/tophat) by [Todd Kulesza](https://github.com/fflewddur).

## Star History

<a href="https://www.star-history.com/?type=date&repos=AstraExt%2Fastra-monitor">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=AstraExt/astra-monitor&type=date&theme=dark&legend=top-left&sealed_token=1jni0Iu5BHiR-V7-znixAJ7232nQMQgcqhERowKFmVxooXcUALqnooOoQT4erRknPE8pJvL2hCBlnxaWlRv6krHW8Y5J8DjxsqzOT-q3_iMaTpL-aA_BT3QC9s7IcULU8pe1cuurZtf4pZGejTh2UhiunLFzGn__ZL_1AYoE05xUiL6q4EFeclLra5JR" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=AstraExt/astra-monitor&type=date&legend=top-left&sealed_token=1jni0Iu5BHiR-V7-znixAJ7232nQMQgcqhERowKFmVxooXcUALqnooOoQT4erRknPE8pJvL2hCBlnxaWlRv6krHW8Y5J8DjxsqzOT-q3_iMaTpL-aA_BT3QC9s7IcULU8pe1cuurZtf4pZGejTh2UhiunLFzGn__ZL_1AYoE05xUiL6q4EFeclLra5JR" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=AstraExt/astra-monitor&type=date&legend=top-left&sealed_token=1jni0Iu5BHiR-V7-znixAJ7232nQMQgcqhERowKFmVxooXcUALqnooOoQT4erRknPE8pJvL2hCBlnxaWlRv6krHW8Y5J8DjxsqzOT-q3_iMaTpL-aA_BT3QC9s7IcULU8pe1cuurZtf4pZGejTh2UhiunLFzGn__ZL_1AYoE05xUiL6q4EFeclLra5JR" />
 </picture>
</a>
