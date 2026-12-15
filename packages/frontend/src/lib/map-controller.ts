import { tmpl } from 'compomint';
import { t } from './i18n.ts';
import * as api from './api.ts';
import * as ui from './ui-util.ts';
import { createZevLeafletMap, type ZevMapController } from './leaflet-map.ts';

export function createMapPageController() {
  const filters = {
    search: '',
    vehicleCode: api.getSelectedVehicleCode() || '',
    roadCategory: '',
    supports1000v: false,
    supportsNacs: false,
    freeParkingOnly: false,
    hasRoofOnly: false,
    showZones: true,
    sortBy: 'real_kw_desc',
    page: 1,
  };

  let mapCtrl: ZevMapController | null = null;
  let allStations: any[] = [];
  let zonesCache: any[] = [];
  let selectedId: string | null = null;

  const listComp = tmpl.zev.MapStationList({
    items: [],
    loading: true,
    onSelect: (st: any) => openDetail(st),
  });

  const detailSlot = tmpl.zev.StationDetailDrawer({
    station: null,
    onClose: () => detailSlot.refresh({ station: null }),
  });

  const vehicleSelectSlot = tmpl.zev.MapVehicleSelector({
    vehicles: [],
    selected: filters.vehicleCode,
    onChange: (code: string) => onVehicleChange(code),
  });

  function onVehicleChange(code: string) {
    filters.vehicleCode = code;
    api.setSelectedVehicleCode(code);
    loadStations();
    if (selectedId) loadDetail(selectedId);
  }

  async function loadStations() {
    try {
      const res = await api.listStations({ ...filters, limit: 100 });
      allStations = res.items || [];
      listComp.refresh({
        items: allStations,
        total: res.total,
        selectedId,
        onSelect: (st: any) => openDetail(st),
      });
      if (mapCtrl) mapCtrl.setStations(allStations, selectedId, (st: any) => openDetail(st));
    } catch (err: any) {
      ui.showToast(err.message, 'error');
    }
  }

  async function loadDetail(id: string) {
    try {
      const detail = await api.getStation(id, filters.vehicleCode);
      detailSlot.refresh({
        station: detail,
        vehicleCode: filters.vehicleCode,
        onClose: () => {
          selectedId = null;
          detailSlot.refresh({ station: null });
        },
        onReport: () => openReportModal(detail),
        onOneTapLog: (unit: any) => openOneTapLog(detail, unit),
      });
    } catch (err: any) {
      ui.showToast(err.message, 'error');
    }
  }

  function openDetail(st: any) {
    selectedId = st.id;
    if (mapCtrl) {
      mapCtrl.focusStation(st.lat, st.lng);
      mapCtrl.setStations(allStations, selectedId, (s: any) => openDetail(s));
    }
    listComp.refresh({
      items: allStations,
      total: allStations.length,
      selectedId,
      onSelect: (s: any) => openDetail(s),
    });
    loadDetail(st.id);
  }

  function openReportModal(station: any) {
    let closeFn = () => {};
    const modal = tmpl.zev.StationReportModal({
      station,
      vehicleCode: filters.vehicleCode,
      onClose: () => closeFn(),
      onSaved: () => {
        closeFn();
        loadDetail(station.id);
      },
    });
    closeFn = ui.openModal(modal);
  }

  function openOneTapLog(station: any, unit: any) {
    if (!api.getToken()) {
      ui.showToast(t('login_required'), 'info');
      (window as any).zevNavigate('/login');
      return;
    }
    let closeFn = () => {};
    const modal = tmpl.zev.AddLogModal({
      prefill: {
        stationId: station.id,
        stationName: station.nameJa,
        unitId: unit?.unitId || '',
        chargerModelCode: unit?.chargerModelCode || '',
        vehicleCode: filters.vehicleCode || 'HYUNDAI_IONIQ5_84',
        locationType: 'public_fast',
      },
      onClose: () => closeFn(),
      onSaved: () => {
        closeFn();
        loadDetail(station.id);
      },
    });
    closeFn = ui.openModal(modal);
  }

  function openAddStation() {
    if (!api.getToken()) {
      ui.showToast(t('login_required'), 'info');
      (window as any).zevNavigate('/login');
      return;
    }
    let closeFn = () => {};
    const modal = tmpl.zev.AddStationModal({
      onClose: () => closeFn(),
      onSaved: () => {
        closeFn();
        loadStations();
      },
    });
    closeFn = ui.openModal(modal);
  }

  async function mount(canvasEl?: HTMLElement) {
    if (canvasEl) {
      mapCtrl = createZevLeafletMap(canvasEl);
    }
    try {
      const [evRes, zones] = await Promise.all([api.listEvModels({ limit: 50 }), api.listZones()]);
      zonesCache = zones || [];
      if (mapCtrl) mapCtrl.setZones(zonesCache, filters.showZones);
      vehicleSelectSlot.refresh({
        vehicles: evRes.items || [],
        selected: filters.vehicleCode,
        onChange: (code: string) => onVehicleChange(code),
      });
    } catch {
      // ignore initial metadata load error
    }
    await loadStations();
  }

  function toggleZones(visible: boolean) {
    filters.showZones = visible;
    if (mapCtrl) mapCtrl.setZones(zonesCache, visible);
  }

  return {
    filters,
    listComp,
    detailSlot,
    vehicleSelectSlot,
    loadStations,
    openAddStation,
    toggleZones,
    mount,
  };
}
