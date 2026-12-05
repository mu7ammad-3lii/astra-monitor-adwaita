/*!
 * Copyright (C) 2023 Lju
 *
 * This file is part of Astra Monitor extension for GNOME Shell.
 * [https://github.com/AstraExt/astra-monitor]
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import Mtk from 'gi://Mtk';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import Signal from './signal.js';
import Utils from './utils/utils.js';
import AnimationUtils from './utils/animationUtils.js';
import ShellCompat from './utils/shellCompat.js';
import Grid from './grid.js';
import Config from './config.js';
import Monitor from './monitor.js';

type AccentPalette = {
    rgb: string;
    lightRgb: string;
    lightHex: string;
    darkHex: string;
};

const ACCENT_PALETTES: Record<string, AccentPalette> = {
    blue: { rgb: '53, 132, 228', lightRgb: '98, 160, 234', lightHex: '#99c1f1', darkHex: '#1c71d8' },
    teal: { rgb: '33, 144, 164', lightRgb: '79, 193, 211', lightHex: '#8fe3ef', darkHex: '#187587' },
    green: { rgb: '58, 148, 74', lightRgb: '87, 227, 137', lightHex: '#8ff0a4', darkHex: '#26a269' },
    yellow: { rgb: '200, 136, 0', lightRgb: '246, 211, 45', lightHex: '#f9f06b', darkHex: '#9c6800' },
    orange: { rgb: '233, 84, 32', lightRgb: '255, 143, 94', lightHex: '#ffbe6f', darkHex: '#c64600' },
    red: { rgb: '230, 45, 66', lightRgb: '246, 97, 81', lightHex: '#ff8a80', darkHex: '#c01c28' },
    pink: { rgb: '213, 97, 153', lightRgb: '235, 132, 181', lightHex: '#f8a5cb', darkHex: '#b43c78' },
    purple: { rgb: '145, 65, 172', lightRgb: '192, 97, 203', lightHex: '#dc8add', darkHex: '#613583' },
    slate: { rgb: '111, 131, 150', lightRgb: '154, 173, 191', lightHex: '#c0cfdd', darkHex: '#506478' },
};

type MenuProps = {
    name?: string;
    scrollable?: boolean;
    numCols?: number;
    arrowSide?: St.Side;
};

type Size = {
    width: number;
    height: number;
};

type OpenUpdateResponseHandler = {
    requestUpdate: () => void;
    requestStarted: boolean;
    waitingForFirstResponse: boolean;
    waitingForSecondResponse: boolean;
    followUp: boolean;
    lifecycleGeneration: number;
};

const LOADING_ICON_STYLE = 'icon-size:1em;min-width:1.2em;margin-right:0.25em;';

export default class MenuBase extends PopupMenu.PopupMenu {
    public static openingSide: St.Side = St.Side.RIGHT;
    private static spinningLoadingIcons: Set<St.Icon> = new Set();
    private static loadingIconDestroySignals: Map<St.Icon, number> = new Map();
    private static loadingSpinTimer: number = 0;
    private static loadingSpinAngle: number = 0;
    private static loadingLabels: WeakMap<
        St.Label,
        {
            icon: St.Icon;
        }
    > = new WeakMap();

    public name: string;
    private statusMenu: PopupMenu.PopupMenuSection;
    private grid: InstanceType<typeof Grid>;
    private utilityBox?: St.BoxLayout;

    private systemMonitorButton?: St.Button;
    private preferencesButton?: St.Button;

    private lastForcedUpdate: Map<string, number> = new Map();
    private openUpdateTimers: Map<string, number> = new Map();
    private openUpdateResponseHandlers: Map<string, OpenUpdateResponseHandler> = new Map();

    private loadingIcons: Set<St.Icon> = new Set();
    private lifecycleGeneration: number = 0;
    private openLifecycleGeneration: number = 0;
    private lifecycleActive: boolean = false;
    private interfaceSettings?: Gio.Settings;
    private accentChangedId?: number;

    constructor(sourceActor: St.Widget, arrowAlignment: number, params: MenuProps = {}) {
        super(sourceActor, arrowAlignment, params.arrowSide ?? MenuBase.openingSide);

        this.name = params.name ?? 'Unnamed Menu';
        Utils.verbose(`Creating ${this.name}`);

        if(params.scrollable) {
            // SCROLLABLE
            const scrollView = new St.ScrollView({
                xExpand: true,
                yExpand: true,
                yAlign: Clutter.ActorAlign.START,
            });
            scrollView.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);

            const boxLayout = new St.BoxLayout({
                ...ShellCompat.getBoxLayoutParams(true),
            });
            scrollView.add_child(boxLayout);

            this.statusMenu = new PopupMenu.PopupMenuSection();
            this.addMenuItem(this.statusMenu);

            const scrollActor = new St.Bin({ child: scrollView });

            this.statusMenu.actor.add_child(scrollActor);

            this.grid = new Grid({ numCols: params.numCols || 2 });
            boxLayout.add_child(this.grid);

            this.actor.add_style_class_name('panel-menu');

            Main.uiGroup.add_child(this.actor);
            this.actor.hide();
        } else {
            // NON-SCROLLABLE
            this.statusMenu = new PopupMenu.PopupMenuSection();
            this.grid = new Grid({ numCols: params.numCols || 2 });

            this.statusMenu.box.add_child(this.grid);
            this.addMenuItem(this.statusMenu);

            this.actor.add_style_class_name('panel-menu');

            Main.uiGroup.add_child(this.actor);

            this.actor.hide();
        }

        this.initAccentListener();
        this.updateThemeClass();
        Config.connect(this, 'changed::theme-style', this.updateThemeClass.bind(this));
    }

    private initAccentListener() {
        try {
            const schemaSource = Gio.SettingsSchemaSource.get_default();
            const schema = schemaSource?.lookup('org.gnome.desktop.interface', true);
            if(schema && schema.has_key('accent-color')) {
                this.interfaceSettings = new Gio.Settings({ schema: 'org.gnome.desktop.interface' });
                this.accentChangedId = this.interfaceSettings.connect('changed::accent-color', () => {
                    this.updateThemeClass();
                });
            }
        } catch(e) {
            /* fallback to default accent */
        }
    }

    private getAccentPalette(): AccentPalette {
        try {
            const accent = this.interfaceSettings?.get_string('accent-color') ?? 'blue';
            return ACCENT_PALETTES[accent] ?? ACCENT_PALETTES.blue;
        } catch(e) {
            return ACCENT_PALETTES.blue;
        }
    }

    private updateThemeClass() {
        if(Utils.themeStyle === 'light') {
            this.grid?.remove_style_class_name('astra-monitor-theme-dark');
            this.grid?.add_style_class_name('astra-monitor-theme-light');
            this.actor?.remove_style_class_name('astra-monitor-popup-menu-dark');
            this.actor?.add_style_class_name('astra-monitor-popup-menu-light');
        } else {
            this.grid?.remove_style_class_name('astra-monitor-theme-light');
            this.grid?.add_style_class_name('astra-monitor-theme-dark');
            this.actor?.remove_style_class_name('astra-monitor-popup-menu-light');
            this.actor?.add_style_class_name('astra-monitor-popup-menu-dark');
        }
        this.applyAccentTheme();
    }

    private applyAccentTheme() {
        const accent = this.getAccentPalette();
        const isLight = Utils.themeStyle === 'light';

        if(this.box) {
            this.box.style = isLight
                ? `background-color: rgba(248, 248, 250, 0.92); border: 1px solid rgba(${accent.rgb}, 0.28); border-radius: 16px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);`
                : `background-color: rgba(24, 24, 28, 0.90); border: 1px solid rgba(${accent.lightRgb}, 0.30); border-radius: 16px; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);`;
        }

        if(this.grid) {
            const cardStyle = isLight
                ? `background-color: rgba(0, 0, 0, 0.035); border: 1px solid rgba(${accent.rgb}, 0.18); border-radius: 12px;`
                : `background-color: rgba(255, 255, 255, 0.055); border: 1px solid rgba(${accent.lightRgb}, 0.18); border-radius: 12px;`;
            const headerStyle = `color: ${isLight ? accent.darkHex : accent.lightHex};`;

            for(const child of this.grid.get_children()) {
                if((child as any).has_style_class_name?.('astra-monitor-menu-subgrid')) {
                    (child as St.Widget).style = cardStyle;
                }
            }
            this.applyHeaderAccentRecursive(this.grid, headerStyle);
        }

        if(this.utilityBox) {
            const btnStyle = isLight
                ? `background-color: rgba(${accent.rgb}, 0.16); border: 1px solid rgba(${accent.rgb}, 0.28);`
                : `background-color: rgba(${accent.rgb}, 0.20); border: 1px solid rgba(${accent.lightRgb}, 0.30);`;

            for(const child of this.utilityBox.get_children()) {
                if(child instanceof St.Button) {
                    child.style = btnStyle;
                }
            }
        }
    }

    static get arrowAlignement() {
        const shellBarPosition = Config.get_string('shell-bar-position');

        if(shellBarPosition === 'top') return St.Side.TOP;
        if(shellBarPosition === 'bottom') return St.Side.BOTTOM;
        if(shellBarPosition === 'left') return St.Side.LEFT;
        return St.Side.RIGHT;
    }

    static getMonitorSize(actorBox: Clutter.ActorBox): Size {
        const display = global.display;
        const rect = new Mtk.Rectangle({
            x: actorBox.x1,
            y: actorBox.y1,
            width: actorBox.x2 - actorBox.x1,
            height: actorBox.y2 - actorBox.y1,
        });
        let monitorIndex = display.get_monitor_index_for_rect(rect);
        if(monitorIndex === -1) monitorIndex = display.get_primary_monitor();
        const geometry = display.get_monitor_geometry(monitorIndex);
        return { width: geometry.width, height: geometry.height };
    }

    private applyHeaderAccentRecursive(actor: Clutter.Actor, headerStyle: string) {
        if((actor as any).has_style_class_name?.('astra-monitor-menu-header-centered')) {
            (actor as St.Widget).style = headerStyle;
        }
        for(const child of actor.get_children()) {
            this.applyHeaderAccentRecursive(child, headerStyle);
        }
    }

    addMenuSection(text: string, add: boolean = true, newLine: boolean = false): St.Label {
        const accent = this.getAccentPalette();
        const isLight = Utils.themeStyle === 'light';
        const label = new St.Label({
            text,
            styleClass: 'astra-monitor-menu-header-centered',
            style: `color: ${isLight ? accent.darkHex : accent.lightHex};`,
        });
        if(add) {
            if(newLine) this.grid.newLine();
            this.addToMenu(label, this.grid.getNumCols());
        }
        return label;
    }

    addMenuSeparator(
        text: string,
        add: boolean = true,
        newLine: boolean = false
    ): PopupMenu.PopupSeparatorMenuItem {
        const separator = new PopupMenu.PopupSeparatorMenuItem(text);
        if(add) {
            if(newLine) this.grid.newLine();
            this.addToMenu(separator, this.grid.getNumCols());
        }
        return separator;
    }

    addToMenu(widget: any, colSpan: number = 1) {
        this.grid.addToGrid(widget, colSpan);
    }

    static createLoadingValue(label: St.Label): St.Widget {
        const box = new St.Widget({
            layoutManager: new Clutter.GridLayout({ orientation: Clutter.Orientation.HORIZONTAL }),
            xExpand: true,
            yAlign: Clutter.ActorAlign.CENTER,
        });
        const icon = new St.Icon({
            gicon: Utils.getLocalIcon('am-loading-symbolic'),
            fallbackIconName: 'dialog-information-symbolic',
            style: LOADING_ICON_STYLE,
            yAlign: Clutter.ActorAlign.CENTER,
        });
        icon.set_pivot_point(0.5, 0.5);
        icon.hide();
        box.add_child(icon);
        box.add_child(label);

        MenuBase.loadingLabels.set(label, {
            icon,
        });
        return box;
    }

    static setLoading(label: St.Label, loading: boolean) {
        const loadingData = MenuBase.loadingLabels.get(label);
        if(!loadingData) {
            if(loading) label.text = '';
            return;
        }

        if(loading) {
            label.text = '';
            MenuBase.startLoadingIcon(loadingData.icon);
        } else {
            MenuBase.stopLoadingIcon(loadingData.icon);
        }
    }

    static startLoadingIcon(icon: St.Icon) {
        if(MenuBase.spinningLoadingIcons.has(icon)) return;

        MenuBase.spinningLoadingIcons.add(icon);
        if(!MenuBase.loadingIconDestroySignals.has(icon)) {
            const destroyId = icon.connect('destroy', () => {
                MenuBase.removeLoadingIcon(icon, false);
                if(MenuBase.spinningLoadingIcons.size === 0) MenuBase.stopLoadingSpinTimer();
            });
            MenuBase.loadingIconDestroySignals.set(icon, destroyId);
        }
        (icon as any).remove_all_transitions?.();
        icon.set_pivot_point(0.5, 0.5);
        icon.rotation_angle_z = AnimationUtils.reducedMotion ? 0 : MenuBase.loadingSpinAngle;
        icon.show();
        if(!AnimationUtils.reducedMotion) MenuBase.startLoadingSpinTimer();
    }

    static stopLoadingIcon(icon: St.Icon) {
        MenuBase.removeLoadingIcon(icon, true);
        if(MenuBase.spinningLoadingIcons.size === 0) MenuBase.stopLoadingSpinTimer();
    }

    protected setLoading(label: St.Label, loading: boolean) {
        const loadingData = MenuBase.loadingLabels.get(label);
        if(loading && !this.isOpen) {
            label.text = '';
            if(loadingData) {
                this.loadingIcons.delete(loadingData.icon);
                MenuBase.stopLoadingIcon(loadingData.icon);
            }
            return;
        }

        if(loadingData) {
            if(loading) this.loadingIcons.add(loadingData.icon);
            else this.loadingIcons.delete(loadingData.icon);
        }

        MenuBase.setLoading(label, loading);
    }

    protected startLoadingIcon(icon: St.Icon) {
        this.loadingIcons.add(icon);
        MenuBase.startLoadingIcon(icon);
    }

    protected stopLoadingIcon(icon: St.Icon) {
        this.loadingIcons.delete(icon);
        MenuBase.stopLoadingIcon(icon);
    }

    protected stopLoadingIndicators() {
        for(const icon of this.loadingIcons) {
            MenuBase.stopLoadingIcon(icon);
        }
        this.loadingIcons.clear();
    }

    private static removeLoadingIcon(icon: St.Icon, reset: boolean) {
        MenuBase.spinningLoadingIcons.delete(icon);

        const destroyId = MenuBase.loadingIconDestroySignals.get(icon);
        if(destroyId !== undefined) {
            /*! Loading icons can be removed while their destroy signal is already being emitted; disconnecting the handler is best-effort cleanup for the normal stop path. */
            try {
                icon.disconnect(destroyId);
            } catch(e) {
                /* empty */
            }
            MenuBase.loadingIconDestroySignals.delete(icon);
        }

        if(!reset) return;

        try {
            (icon as any).remove_all_transitions?.();
            icon.rotation_angle_z = 0;
            icon.hide();
        } catch(e) {
            /* icon is already disposed */
        }
    }

    private static startLoadingSpinTimer() {
        if(MenuBase.loadingSpinTimer !== 0 || AnimationUtils.reducedMotion) return;

        MenuBase.loadingSpinTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            if(MenuBase.spinningLoadingIcons.size === 0 || AnimationUtils.reducedMotion) {
                if(AnimationUtils.reducedMotion) {
                    for(const icon of MenuBase.spinningLoadingIcons) {
                        try {
                            icon.rotation_angle_z = 0;
                        } catch(e) {
                            MenuBase.removeLoadingIcon(icon, false);
                        }
                    }
                }
                MenuBase.loadingSpinTimer = 0;
                return GLib.SOURCE_REMOVE;
            }

            MenuBase.loadingSpinAngle = (MenuBase.loadingSpinAngle + 18) % 360;
            for(const icon of MenuBase.spinningLoadingIcons) {
                try {
                    if(!icon.mapped) continue;
                    icon.rotation_angle_z = MenuBase.loadingSpinAngle;
                } catch(e) {
                    MenuBase.removeLoadingIcon(icon, false);
                }
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    private static stopLoadingSpinTimer() {
        if(MenuBase.loadingSpinTimer === 0) return;

        GLib.source_remove(MenuBase.loadingSpinTimer);
        MenuBase.loadingSpinTimer = 0;
    }

    get selectionStyle(): string {
        const accent = this.getAccentPalette();
        if(Utils.themeStyle === 'light')
            return `background-color:rgba(${accent.rgb},0.16);border:1px solid rgba(${accent.rgb},0.32);border-radius:8px;`;
        return `background-color:rgba(${accent.rgb},0.24);border:1px solid rgba(${accent.lightRgb},0.36);border-radius:8px;`;
    }

    addUtilityButtons(category?: string, addButtons?: (box: St.BoxLayout) => void) {
        this.utilityBox = new St.BoxLayout({
            styleClass: 'astra-monitor-menu-button-box',
            xAlign: Clutter.ActorAlign.CENTER,
            reactive: true,
            xExpand: true,
        });

        if(addButtons) addButtons(this.utilityBox);

        // System Monitor
        const appSys = Shell.AppSystem.get_default();
        let app = appSys.lookup_app('org.gnome.SystemMonitor.desktop');
        if(app) {
            this.systemMonitorButton = new St.Button({ styleClass: 'button' });
            this.systemMonitorButton.child = new St.Icon({
                gicon: Utils.getLocalIcon('am-system-monitor-symbolic'),
                fallbackIconName: 'org.gnome.SystemMonitor-symbolic',
            });

            Signal.connect(this.systemMonitorButton, 'clicked', () => {
                this.close(AnimationUtils.getMenuParams(true));
                app.activate();
            });
            this.utilityBox.add_child(this.systemMonitorButton);
        } else {
            // GNOME <=45
            app = appSys.lookup_app('gnome-system-monitor.desktop');
            if(app) {
                this.systemMonitorButton = new St.Button({ styleClass: 'button' });
                this.systemMonitorButton.child = new St.Icon({
                    gicon: Utils.getLocalIcon('am-system-monitor-symbolic'),
                    fallbackIconName: 'org.gnome.SystemMonitor-symbolic',
                });

                Signal.connect(this.systemMonitorButton, 'clicked', () => {
                    this.close(AnimationUtils.getMenuParams(true));
                    app.activate();
                });
                this.utilityBox.add_child(this.systemMonitorButton);
            }
        }

        // Astra Monitor preferences
        this.preferencesButton = new St.Button({ styleClass: 'button' });
        this.preferencesButton.child = new St.Icon({
            gicon: Utils.getLocalIcon('am-settings-symbolic'),
            fallbackIconName: 'preferences-system-symbolic',
        });
        Signal.connect(this.preferencesButton, 'clicked', () => {
            this.close(AnimationUtils.getMenuParams(true));
            try {
                if(category) Config.set('queued-pref-category', category, 'string');
                if(!Utils.extension) throw new Error('Extension not found');
                Utils.extension.openPreferences();
            } catch(err) {
                Utils.log(`Error opening settings: ${err}`);
            }
        });
        this.utilityBox.add_child(this.preferencesButton);

        this.addToMenu(this.utilityBox, this.grid.getNumCols());
        this.applyAccentTheme();
    }

    queueOpenLifecycle() {
        const generation = ++this.lifecycleGeneration;
        Utils.lowPriorityTask(() => {
            if(!this.isLifecycleCurrent(generation, true)) return;
            this.runOpenLifecycle(generation);
        });
    }

    queueCloseLifecycle() {
        const generation = ++this.lifecycleGeneration;
        Utils.lowPriorityTask(() => {
            if(!this.isLifecycleCurrent(generation, false)) return;
            this.runCloseLifecycle();
        });
    }

    private isLifecycleCurrent(generation: number, open: boolean): boolean {
        return this.lifecycleGeneration === generation && this.isOpen === open;
    }

    private runOpenLifecycle(generation: number) {
        if(this.lifecycleActive) {
            if(this.openLifecycleGeneration === generation) return;
            this.runCloseLifecycle();
        }

        this.lifecycleActive = true;
        this.openLifecycleGeneration = generation;
        this.applyAccentTheme();

        try {
            this.onOpen().catch(e => {
                Utils.error('Error opening menu', e instanceof Error ? e : new Error(String(e)));
            });
        } catch(e) {
            Utils.error('Error opening menu', e instanceof Error ? e : new Error(String(e)));
            this.runCloseLifecycle();
        }
    }

    private runCloseLifecycle() {
        if(!this.lifecycleActive) {
            this.cancelOpenUpdates();
            this.stopLoadingIndicators();
            return;
        }

        this.lifecycleActive = false;
        this.openLifecycleGeneration = 0;

        try {
            this.onClose();
        } catch(e) {
            Utils.error('Error closing menu', e instanceof Error ? e : new Error(String(e)));
        }
    }

    async onOpen() {}

    onClose() {
        this.cancelOpenUpdates();
        this.stopLoadingIndicators();
    }

    protected canUseCachedValue(
        monitor: Monitor,
        key: string,
        maxAgeMultiplier: number = 3
    ): boolean {
        return monitor.hasFreshValue(key, monitor.updateFrequencyMs * maxAgeMultiplier);
    }

    protected shouldRequestOpenUpdate(monitor: Monitor, openDelayMs: number = 100): boolean {
        const dueIn = monitor.dueIn;
        return dueIn < 0 || dueIn - openDelayMs > monitor.updateFrequencyMs / 2;
    }

    protected scheduleOpenUpdate(
        code: string,
        monitor: Monitor,
        requestUpdate: () => void,
        openDelayMs: number = 100
    ) {
        this.cancelOpenUpdate(code);
        if(!this.shouldRequestOpenUpdate(monitor, openDelayMs)) return;

        const lifecycleGeneration = this.lifecycleGeneration;
        const timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, openDelayMs, () => {
            this.openUpdateTimers.delete(code);
            if(this.isLifecycleCurrent(lifecycleGeneration, true)) requestUpdate();
            return GLib.SOURCE_REMOVE;
        });
        this.openUpdateTimers.set(code, timerId);
    }

    protected scheduleTwoSampleOpenUpdate(
        code: string,
        monitor: Monitor,
        requestUpdate: () => void,
        openDelayMs: number = 100
    ) {
        this.cancelOpenUpdate(code);

        const dueIn = monitor.dueIn;
        const followUp = dueIn < 0 || dueIn > 700;
        this.openUpdateResponseHandlers.set(code, {
            requestUpdate,
            requestStarted: false,
            waitingForFirstResponse: true,
            waitingForSecondResponse: false,
            followUp,
            lifecycleGeneration: this.lifecycleGeneration,
        });

        const lifecycleGeneration = this.lifecycleGeneration;
        const timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, openDelayMs, () => {
            this.openUpdateTimers.delete(code);
            if(this.isLifecycleCurrent(lifecycleGeneration, true)) {
                const handler = this.openUpdateResponseHandlers.get(code);
                if(handler) handler.requestStarted = true;
                requestUpdate();
            } else {
                this.openUpdateResponseHandlers.delete(code);
            }
            return GLib.SOURCE_REMOVE;
        });
        this.openUpdateTimers.set(code, timerId);
    }

    protected bindOpenUpdate(
        code: string,
        callback: (...args: any[]) => void
    ): (...args: any[]) => void {
        return (...args: any[]) => {
            if(!this.handleOpenUpdateResponse(code)) return;
            callback(...args);
        };
    }

    private handleOpenUpdateResponse(code: string): boolean {
        const handler = this.openUpdateResponseHandlers.get(code);
        if(!handler) return this.isOpen;
        if(!this.isLifecycleCurrent(handler.lifecycleGeneration, true)) {
            this.openUpdateResponseHandlers.delete(code);
            return false;
        }
        if(!handler.requestStarted) return true;

        if(handler.waitingForSecondResponse) {
            this.openUpdateResponseHandlers.delete(code);
            return true;
        }

        if(!handler.waitingForFirstResponse) return true;
        handler.waitingForFirstResponse = false;

        if(!handler.followUp) {
            handler.waitingForSecondResponse = true;
            return true;
        }

        const followUpCode = `${code}:follow-up`;
        const timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
            this.openUpdateTimers.delete(followUpCode);
            if(this.isLifecycleCurrent(handler.lifecycleGeneration, true)) {
                handler.waitingForSecondResponse = true;
                handler.requestUpdate();
            } else {
                this.openUpdateResponseHandlers.delete(code);
            }
            return GLib.SOURCE_REMOVE;
        });
        this.openUpdateTimers.set(followUpCode, timerId);
        return true;
    }

    protected isOpenUpdatePending(code: string): boolean {
        return this.openUpdateResponseHandlers.has(code);
    }

    protected cancelOpenUpdate(code: string) {
        const timerId = this.openUpdateTimers.get(code);
        if(timerId !== undefined) {
            GLib.source_remove(timerId);
            this.openUpdateTimers.delete(code);
        }

        const followUpCode = `${code}:follow-up`;
        const followUpTimerId = this.openUpdateTimers.get(followUpCode);
        if(followUpTimerId !== undefined) {
            GLib.source_remove(followUpTimerId);
            this.openUpdateTimers.delete(followUpCode);
        }

        this.openUpdateResponseHandlers.delete(code);
    }

    protected cancelOpenUpdates() {
        for(const timerId of this.openUpdateTimers.values()) {
            GLib.source_remove(timerId);
        }
        this.openUpdateTimers.clear();
        this.openUpdateResponseHandlers.clear();
    }

    protected updateFreshOrShowLoading(
        monitor: Monitor,
        key: string,
        code: string,
        showLoading: () => void
    ): boolean {
        if(this.canUseCachedValue(monitor, key)) {
            this.update(code, true);
            return true;
        }

        showLoading();
        return false;
    }

    protected needsUpdate(code: string, forced: boolean = false) {
        if(forced) {
            const lastUpdate = this.lastForcedUpdate.get(code);

            if(lastUpdate && Date.now() - lastUpdate < 1000) {
                return false;
            }
            this.lastForcedUpdate.set(code, Date.now());
        }
        return true;
    }

    update(_code: string, _forced: boolean = false) {
        Utils.error('update() needs to be overridden');
    }

    override destroy(): void {
        this.close(AnimationUtils.getMenuParams(false));
        if(this.interfaceSettings && this.accentChangedId !== undefined) {
            this.interfaceSettings.disconnect(this.accentChangedId);
            this.accentChangedId = undefined;
        }
        this.interfaceSettings = undefined;
        Config.clear(this);
        Signal.clear(this);
        Signal.clear(this.systemMonitorButton);
        Signal.clear(this.preferencesButton);

        this.onClose();

        this.systemMonitorButton?.destroy();
        this.systemMonitorButton = undefined as any;

        this.preferencesButton?.destroy();
        this.preferencesButton = undefined as any;

        this.grid?.destroy();
        this.grid = undefined as any;

        this.statusMenu?.destroy();
        this.statusMenu = undefined as any;

        this.removeAll();
        Main.uiGroup.remove_child(this.actor);
        super.destroy();
    }
}
