import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  effect,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { GooglePlacesPeriod, NearbyPlaceOption, Toilet, SummaryBounds } from '../../core/models/toilet.model';
import { Coordinates } from '../../core/services/location.service';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { TranslationService } from '../../core/services/translation.service';
import { GoogleMapsLoaderService } from '../../core/services/google-maps-loader.service';
import { ThemeService } from '../../core/services/theme.service';
import { environment } from '../../../environments/environment';

const DARK_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#242f3e' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#242f3e' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#746855' }] },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#d59563' }]
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#d59563' }]
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#263c3f' }]
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#6b9a76' }]
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#38414e' }]
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#212a37' }]
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#9ca5b3' }]
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#746855' }]
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#1f2835' }]
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#f3d19c' }]
  },
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#2f3948' }]
  },
  {
    featureType: 'transit.station',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#d59563' }]
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#17263c' }]
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#515c6d' }]
  },
  {
    featureType: 'water',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#17263c' }]
  }
];

export interface MapCreateEvent extends Coordinates {
  place?: NearbyPlaceOption;
}

@Component({
  selector: 'app-map',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `
    <div class="relative w-full h-full min-h-[300px]">
      <!-- Map Container -->
      <div #mapContainer class="w-full h-full"></div>

      <!-- Loading Overlay if Google Maps is still loading -->
      @if (!isMapReady()) {
        <div class="absolute inset-0 bg-gray-50 dark:bg-gray-900 flex items-center justify-center z-10">
          <div class="flex items-center gap-2 text-purple-700 dark:text-purple-400 text-sm font-semibold">
            <svg class="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <path d="M12 2v4M12 18v4"/>
            </svg>
            <span>Google Maps wird geladen...</span>
          </div>
        </div>
      }

      <!-- Floating Controls Top-Right -->
      <div class="absolute top-4 right-4 z-10 flex flex-col gap-2">
        <!-- Satellite / Roadmap Toggle -->
        <button
          type="button"
          (click)="toggleMapType()"
          class="p-2.5 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md rounded-xl shadow-md border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:text-purple-700 dark:hover:text-purple-400 hover:bg-white dark:hover:bg-gray-800 transition-all active:scale-95"
          [title]="isSatellite() ? 'Karte' : 'Satellit'"
        >
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/>
            <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
          </svg>
        </button>

        <!-- Locate User CTA -->
        <button
          type="button"
          (click)="centerOnUser()"
          class="p-2.5 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md rounded-xl shadow-md border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:text-purple-700 dark:hover:text-purple-400 hover:bg-white dark:hover:bg-gray-800 transition-all active:scale-95"
          [title]="'nav.nearby' | translate"
        >
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>
          </svg>
        </button>
      </div>

      <!-- Add Restroom FAB Bottom-Right on Map -->
      <button
        type="button"
        (click)="onAddRestroomAtCenter()"
        class="absolute bottom-6 right-4 z-10 hidden md:flex items-center gap-2 px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-full shadow-lg font-semibold text-sm transition-all active:scale-95"
      >
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="12" y1="5" x2="12" y2="19"/>
          <line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
        <span>{{ 'nav.addToilet' | translate }}</span>
      </button>
    </div>
  `
})
export class MapComponent implements OnInit, OnChanges, OnDestroy {
  @ViewChild('mapContainer', { static: true }) mapContainerElement!: ElementRef<HTMLDivElement>;

  private readonly mapsLoader = inject(GoogleMapsLoaderService);
  private readonly translationService = inject(TranslationService);
  readonly themeService = inject(ThemeService);

  @Input() toilets: Toilet[] = [];
  @Input() selectedToilet: Toilet | null = null;
  @Input() center: Coordinates = { lat: 52.520008, lon: 13.404954 };
  @Input() zoom = 14;
  @Input() userLocation: Coordinates | null = null;
  @Input() searchLocation: { lat: number; lon: number; name?: string } | null = null;

  @Output() boundsChange = new EventEmitter<{ south: number; west: number; north: number; east: number }>();
  @Output() toiletSelect = new EventEmitter<Toilet | null>();
  @Output() openDetails = new EventEmitter<Toilet>();
  @Output() mapCreate = new EventEmitter<MapCreateEvent>();

  readonly isSatellite = signal<boolean>(false);
  readonly isMapReady = signal<boolean>(false);

  private googleMap?: google.maps.Map;
  private infoWindow?: any;
  private infoWindowMode: 'toilet' | 'add_here' | 'poi' | null = null;
  private poiRequestCounter = 0;
  private markersMap = new Map<number, google.maps.marker.AdvancedMarkerElement>();
  private summaryRectangles = new Map<number, google.maps.Rectangle>();
  private userMarker?: google.maps.marker.AdvancedMarkerElement;
  private searchPlaceMarker?: google.maps.marker.AdvancedMarkerElement;
  private idleListener?: google.maps.MapsEventListener;
  private zoomListener?: google.maps.MapsEventListener;
  private dragStartListener?: google.maps.MapsEventListener;
  private mapClickListener?: google.maps.MapsEventListener;
  private clickListener?: google.maps.MapsEventListener;
  private moveEndTimer?: ReturnType<typeof setTimeout>;
  private lastEmittedBounds?: { south: number; west: number; north: number; east: number };
  private isFirstThemeRun = true;

  constructor() {
    effect(() => {
      const isDark = this.themeService.isDark();
      if (this.isFirstThemeRun) {
        this.isFirstThemeRun = false;
        return;
      }
      if (this.googleMap) {
        this.reloadGoogleMap();
      }
    });
  }

  ngOnInit(): void {
    this.initGoogleMap();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.googleMap) return;

    if (changes['toilets']) {
      this.updateToiletMarkers();
    }

    if (changes['selectedToilet']) {
      this.highlightSelectedMarkersOnly();
      this.updateActiveInfoWindow();
    }

    if (changes['userLocation'] && this.userLocation) {
      this.updateUserMarker();
    }

    if (changes['searchLocation']) {
      this.updateSearchPlaceMarker();
    }

    if (changes['center'] && !changes['center'].firstChange && this.center) {
      this.googleMap.panTo({ lat: this.center.lat, lng: this.center.lon });
    }
  }

  ngOnDestroy(): void {
    this.cleanupMap();
  }

  private cleanupMap(): void {
    if (this.moveEndTimer) clearTimeout(this.moveEndTimer);
    if (this.idleListener) google.maps.event.removeListener(this.idleListener);
    if (this.zoomListener) google.maps.event.removeListener(this.zoomListener);
    if (this.dragStartListener) google.maps.event.removeListener(this.dragStartListener);
    if (this.mapClickListener) google.maps.event.removeListener(this.mapClickListener);
    if (this.clickListener) google.maps.event.removeListener(this.clickListener);
    this.idleListener = undefined;
    this.zoomListener = undefined;
    this.dragStartListener = undefined;
    this.mapClickListener = undefined;
    this.clickListener = undefined;
    this.poiRequestCounter++;
    this.infoWindow?.close();
    this.infoWindow = undefined;
    this.infoWindowMode = null;
    this.clearAllMarkers();
  }

  private reloadGoogleMap(): void {
    if (!this.googleMap || typeof google === 'undefined') return;

    // Capture current view state
    const center = this.googleMap.getCenter();
    const currentCenter = center
      ? { lat: center.lat(), lng: center.lng() }
      : { lat: this.center.lat, lng: this.center.lon };
    const currentZoom = this.googleMap.getZoom() ?? this.zoom;
    const currentMapTypeId = this.googleMap.getMapTypeId() ?? (this.isSatellite() ? google.maps.MapTypeId.HYBRID : google.maps.MapTypeId.ROADMAP);

    this.cleanupMap();
    if (this.mapContainerElement?.nativeElement) {
      this.mapContainerElement.nativeElement.innerHTML = '';
    }

    this.initGoogleMap(currentCenter, currentZoom, currentMapTypeId);
  }

  private async initGoogleMap(
    centerOverride?: { lat: number; lng: number },
    zoomOverride?: number,
    mapTypeIdOverride?: google.maps.MapTypeId | string
  ): Promise<void> {
    try {
      const g = await this.mapsLoader.load();
      const isDark = this.themeService.isDark();
      const colorScheme = (g.maps as any).ColorScheme;

      const center = centerOverride || { lat: this.center.lat, lng: this.center.lon };
      const zoom = zoomOverride !== undefined ? zoomOverride : this.zoom;
      const mapTypeId = mapTypeIdOverride || (this.isSatellite() ? g.maps.MapTypeId.HYBRID : g.maps.MapTypeId.ROADMAP);

      const mapOptions: google.maps.MapOptions = {
        center,
        zoom,
        mapTypeId,
        mapId: environment.googleMapsMapId || 'DEMO_MAP_ID',
        internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
        disableDefaultUI: true,
        zoomControl: true,
        zoomControlOptions: {
          position: google.maps.ControlPosition.TOP_LEFT
        },
        gestureHandling: 'greedy',
        styles: isDark ? DARK_MAP_STYLE : null,
        ...(colorScheme ? { colorScheme: isDark ? colorScheme.DARK : colorScheme.LIGHT } : {})
      } as google.maps.MapOptions;

      this.googleMap = new g.maps.Map(this.mapContainerElement.nativeElement, mapOptions);
      this.infoWindow = new google.maps.InfoWindow({
        disableAutoPan: true
      });
      this.infoWindow.addListener('closeclick', () => {
        this.poiRequestCounter++;
        this.infoWindowMode = null;
        if (this.selectedToilet) {
          this.toiletSelect.emit(null);
        }
      });
      this.isMapReady.set(true);

      // Close info window and deselect toilet when user starts dragging the map
      this.dragStartListener = this.googleMap.addListener('dragstart', () => {
        this.poiRequestCounter++;
        this.infoWindow?.close();
        this.infoWindowMode = null;
        if (this.selectedToilet) {
          this.toiletSelect.emit(null);
        }
      });

      // On click/tap on map: handle POI clicks with custom InfoWindow or open add-here tooltip
      this.mapClickListener = this.googleMap.addListener(
        'click',
        (e: google.maps.MapMouseEvent | google.maps.IconMouseEvent) => {
          if (this.selectedToilet) {
            this.toiletSelect.emit(null);
          }

          const iconEvent = e as google.maps.IconMouseEvent;
          if (iconEvent.placeId && e.latLng && this.infoWindow) {
            iconEvent.stop();
            this.handlePoiClick(iconEvent.placeId, e.latLng);
            return;
          }

          this.poiRequestCounter++;
          if (e.latLng && this.infoWindow) {
            const lat = e.latLng.lat();
            const lon = e.latLng.lng();
            const content = this.createAddHereInfoWindowContent({ lat, lon });
            this.infoWindowMode = 'add_here';
            this.infoWindow.setContent(content);
            this.infoWindow.setOptions({ disableAutoPan: true });
            this.infoWindow.setPosition(e.latLng);
            this.infoWindow.open({
              map: this.googleMap
            });
          }
        }
      );

      // Listen for user drag and zoom interaction
      this.idleListener = this.googleMap.addListener('dragend', () => {
        this.emitCurrentBounds();
      });
      this.zoomListener = this.googleMap.addListener('zoom_changed', () => {
        this.emitCurrentBounds();
      });

      // Right-click / contextmenu event
      this.clickListener = this.googleMap.addListener('rightclick', (e: google.maps.MapMouseEvent) => {
        if (e.latLng) {
          this.poiRequestCounter++;
          this.infoWindow?.close();
          this.infoWindowMode = null;
          this.mapCreate.emit({ lat: e.latLng.lat(), lon: e.latLng.lng() });
        }
      });

      this.updateToiletMarkers();
      this.updateUserMarker();
      this.updateSearchPlaceMarker();
    } catch (err) {
      console.error('Google Maps failed to initialize:', err);
    }
  }

  private emitCurrentBounds(): void {
    if (!this.googleMap) return;
    if (this.moveEndTimer) clearTimeout(this.moveEndTimer);

    this.moveEndTimer = setTimeout(() => {
      const bounds = this.googleMap?.getBounds();
      if (!bounds) return;

      const sw = bounds.getSouthWest();
      const ne = bounds.getNorthEast();
      const newBounds = {
        south: sw.lat(),
        west: sw.lng(),
        north: ne.lat(),
        east: ne.lng()
      };

      // Suppress duplicate calls if the bounds haven't shifted
      if (this.lastEmittedBounds) {
        const dSouth = Math.abs(this.lastEmittedBounds.south - newBounds.south);
        const dWest = Math.abs(this.lastEmittedBounds.west - newBounds.west);
        const dNorth = Math.abs(this.lastEmittedBounds.north - newBounds.north);
        const dEast = Math.abs(this.lastEmittedBounds.east - newBounds.east);

        if (dSouth < 0.0001 && dWest < 0.0001 && dNorth < 0.0001 && dEast < 0.0001) {
          return;
        }
      }

      this.lastEmittedBounds = newBounds;
      this.boundsChange.emit(newBounds);
    }, 300);
  }

  private updateToiletMarkers(): void {
    if (!this.googleMap || typeof google === 'undefined' || !google.maps.marker) return;

    const currentToiletIds = new Set(this.toilets.map((t) => t.id));

    // Remove markers that are no longer in the list
    for (const [id, marker] of this.markersMap.entries()) {
      if (!currentToiletIds.has(id)) {
        marker.map = null;
        this.markersMap.delete(id);
      }
    }

    // Remove summary rectangles that are no longer in the list
    for (const [id, rect] of this.summaryRectangles.entries()) {
      if (!currentToiletIds.has(id)) {
        rect.setMap(null);
        this.summaryRectangles.delete(id);
      }
    }

    // Add or update markers and rectangles
    for (const toilet of this.toilets) {
      if (toilet.isSummary && toilet.summaryBounds) {
        if (!this.summaryRectangles.has(toilet.id)) {
          const isSelected = this.selectedToilet?.id === toilet.id;
          const rect = new google.maps.Rectangle({
            bounds: {
              south: toilet.summaryBounds.south,
              west: toilet.summaryBounds.west,
              north: toilet.summaryBounds.north,
              east: toilet.summaryBounds.east
            },
            map: this.googleMap,
            fillColor: '#9333ea',
            fillOpacity: isSelected ? 0.28 : 0.12,
            strokeColor: '#a855f7',
            strokeOpacity: isSelected ? 0.85 : 0.45,
            strokeWeight: isSelected ? 2.5 : 1.2,
            clickable: true,
            zIndex: isSelected ? 20 : 5
          });

          rect.addListener('click', () => {
            this.toiletSelect.emit(toilet);
          });

          this.summaryRectangles.set(toilet.id, rect);
        }
      }

      if (this.markersMap.has(toilet.id)) continue;

      const position = { lat: toilet.lat, lng: toilet.lon };
      const el = toilet.isSummary ? this.createSummaryPinElement(toilet) : this.createPinElement(toilet);

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toiletSelect.emit(toilet);
      });

      const title = toilet.isSummary
        ? this.getSummaryTitle(toilet)
        : (toilet.owner || toilet.name);

      const advMarker = new google.maps.marker.AdvancedMarkerElement({
        map: this.googleMap,
        position,
        content: el,
        title,
        zIndex: this.selectedToilet?.id === toilet.id ? 100 : 1
      });

      this.markersMap.set(toilet.id, advMarker);
    }

    this.highlightSelectedMarkersOnly();
  }

  getSummaryTitle(toilet: Toilet): string {
    const loc = toilet.summaryLocationName;
    return loc
      ? this.translationService.t('summary.toiletsAround', { count: toilet.summaryCount ?? 0, location: loc })
      : this.translationService.t('summary.toiletsInArea', { count: toilet.summaryCount ?? 0 });
  }

  private createSummaryPinElement(toilet: Toilet): HTMLElement {
    const el = document.createElement('div');
    el.className = 'custom-summary-pin';
    el.setAttribute('data-id', toilet.id.toString());

    const countEl = document.createElement('span');
    countEl.className = 'summary-count';
    countEl.textContent = (toilet.summaryCount ?? 1).toString();
    el.appendChild(countEl);

    const subEl = document.createElement('span');
    subEl.className = 'summary-sub';
    subEl.textContent = 'WC';
    el.appendChild(subEl);

    return el;
  }

  private getMarkerIconName(toilet: Toilet): string {
    const isWheelchair = Boolean(toilet.hasWheelchairAccess || (toilet as any).has_wheelchair_access);
    const isGenderSep = Boolean(toilet.isGenderSeparated || (toilet as any).is_gender_separated);

    if (isWheelchair) {
      return 'toiletAccessible';
    } else if (isGenderSep) {
      return 'toiletGenderSeparated';
    } else {
      return 'toiletUnisex';
    }
  }

  private createPinElement(toilet: Toilet): HTMLElement {
    const el = document.createElement('div');
    el.className = 'custom-map-pin';
    el.setAttribute('data-id', toilet.id.toString());

    const isClosed = Boolean(
      toilet.status === 'temporary_closed' ||
      toilet.temporaryClosed ||
      (toilet as any).temporary_closed
    );
    const iconName = this.getMarkerIconName(toilet);

    const img = document.createElement('img');
    img.src = `/assets/${iconName}.png`;
    img.alt = toilet.name || 'Toilet';
    img.className = 'w-12 h-12 object-contain pointer-events-none';

    if (isClosed) {
      img.style.filter = 'grayscale(100%) opacity(0.65)';
      el.style.borderColor = '#9ca3af';
    }

    el.appendChild(img);
    return el;
  }

  private highlightSelectedMarkersOnly(): void {
    if (!this.selectedToilet) {
      this.markersMap.forEach((marker) => {
        if (marker.content) {
          (marker.content as HTMLElement).classList.remove('active');
          marker.zIndex = 1;
        }
      });
      this.summaryRectangles.forEach((rect) => {
        rect.setOptions({
          fillOpacity: 0.12,
          strokeOpacity: 0.45,
          strokeWeight: 1.2,
          zIndex: 5
        });
      });
      return;
    }

    this.markersMap.forEach((marker, id) => {
      if (marker.content) {
        const el = marker.content as HTMLElement;
        if (id === this.selectedToilet!.id) {
          el.classList.add('active');
          marker.zIndex = 100;
        } else {
          el.classList.remove('active');
          marker.zIndex = 1;
        }
      }
    });

    this.summaryRectangles.forEach((rect, id) => {
      const isSelected = id === this.selectedToilet!.id;
      rect.setOptions({
        fillOpacity: isSelected ? 0.28 : 0.12,
        strokeOpacity: isSelected ? 0.85 : 0.45,
        strokeWeight: isSelected ? 2.5 : 1.2,
        zIndex: isSelected ? 20 : 5
      });
    });
  }

  private getToiletTypeDescription(toilet: Toilet): string {
    const types: string[] = [];

    const isWheelchair = Boolean(toilet.hasWheelchairAccess || (toilet as any).has_wheelchair_access);
    const isGenderSep = Boolean(toilet.isGenderSeparated || (toilet as any).is_gender_separated);
    const isUnisex = Boolean(toilet.isUnisex || (toilet as any).is_unisex);
    const hasChanging = Boolean(toilet.hasChangingTable || (toilet as any).has_changing_table);

    if (isWheelchair) {
      types.push(this.translationService.t('attr.wheelchair'));
    }
    if (isGenderSep) {
      types.push(this.translationService.t('attr.genderSeparated'));
    }
    if (isUnisex) {
      types.push(this.translationService.t('attr.unisex'));
    }
    if (hasChanging) {
      types.push(this.translationService.t('attr.changingTable'));
    }

    const euroKeyVal = toilet.euroKey ?? (toilet as any).euro_key;
    if (euroKeyVal === 'yes' || euroKeyVal === 'true' || euroKeyVal === '1' || euroKeyVal === true || euroKeyVal === 1) {
      types.push(this.translationService.t('attr.euroKey'));
    }

    if (types.length === 0) {
      const isPublic = toilet.publicAccessible !== false && (toilet as any).public_accessible !== false && (toilet as any).public_accessible !== 0 && (toilet as any).public_accessible !== '0';
      types.push(isPublic ? this.translationService.t('attr.public') : this.translationService.t('attr.nonPublic'));
    }

    return types.join(', ');
  }

  private createInfoWindowContent(toilet: Toilet): HTMLElement {
    const container = document.createElement('div');
    container.className = 'p-1.5 max-w-[260px] text-left font-sans select-text';

    if (toilet.isSummary) {
      const headlineEl = document.createElement('div');
      headlineEl.className = 'font-bold text-sm text-gray-900 dark:text-white leading-tight mb-1';
      headlineEl.textContent = this.getSummaryTitle(toilet);
      container.appendChild(headlineEl);

      const hintEl = document.createElement('div');
      hintEl.className = 'text-xs text-gray-600 dark:text-gray-300 leading-snug mb-2';
      hintEl.textContent = this.translationService.t('summary.zoomHint');
      container.appendChild(hintEl);

      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-semibold text-xs rounded-xl shadow-md transition-all cursor-pointer w-full';
      zoomBtn.innerHTML = `
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <circle cx="11" cy="11" r="8"/>
          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          <line x1="11" y1="8" x2="11" y2="14"/>
          <line x1="8" y1="11" x2="14" y2="11"/>
        </svg>
        <span>${this.translationService.t('summary.zoomIn')}</span>
      `;
      zoomBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (toilet.summaryBounds && this.googleMap) {
          this.googleMap.fitBounds({
            south: toilet.summaryBounds.south,
            west: toilet.summaryBounds.west,
            north: toilet.summaryBounds.north,
            east: toilet.summaryBounds.east
          });
        } else if (this.googleMap) {
          this.googleMap.setCenter({ lat: toilet.lat, lng: toilet.lon });
          this.googleMap.setZoom((this.googleMap.getZoom() ?? 12) + 2);
        }
      });
      container.appendChild(zoomBtn);

      return container;
    }

    const hasOwner = Boolean(toilet.owner && toilet.owner.trim().length > 0);
    const headline = hasOwner ? toilet.owner! : (toilet.name || this.translationService.t('app.title'));
    const subheadline = hasOwner && toilet.name && toilet.name.trim().length > 0 && toilet.name !== toilet.owner
      ? toilet.name
      : null;

    // 1. Headline (owner or fallback toilet name)
    const headlineEl = document.createElement('div');
    headlineEl.className = 'font-bold text-sm text-gray-900 dark:text-white leading-tight mb-0.5';
    headlineEl.textContent = headline;
    container.appendChild(headlineEl);

    // 1b. Sub-headline (toilet name if owner is headline)
    if (subheadline) {
      const subEl = document.createElement('div');
      subEl.className = 'text-xs text-gray-500 dark:text-gray-400 font-medium leading-snug mb-1';
      subEl.textContent = subheadline;
      container.appendChild(subEl);
    }

    // 2. Text representation of toilet type
    const typeEl = document.createElement('div');
    typeEl.className = 'text-xs font-semibold text-purple-700 dark:text-purple-400 leading-snug mb-1';
    typeEl.textContent = this.getToiletTypeDescription(toilet);
    container.appendChild(typeEl);

    // 3. Address
    if (toilet.address) {
      const addressEl = document.createElement('div');
      addressEl.className = 'text-xs text-gray-600 dark:text-gray-300 leading-snug mb-2';
      addressEl.textContent = toilet.address;
      container.appendChild(addressEl);
    }

    // 4. Link to open the details view
    const linkEl = document.createElement('button');
    linkEl.type = 'button';
    linkEl.className = 'inline-flex items-center gap-1 text-xs font-bold text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300 hover:underline cursor-pointer pt-1.5 border-t border-gray-100 dark:border-gray-700 w-full text-left';
    linkEl.innerHTML = `<span>${this.translationService.t('detail.viewDetails')}</span> <span aria-hidden="true">&rarr;</span>`;
    linkEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.openDetails.emit(toilet);
    });
    container.appendChild(linkEl);

    return container;
  }

  private createAddHereInfoWindowContent(coords: Coordinates): HTMLElement {
    const container = document.createElement('div');
    container.className = 'p-1 text-center font-sans';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-semibold text-xs rounded-xl shadow-md transition-all cursor-pointer select-none';
    btn.innerHTML = `
      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <line x1="12" y1="5" x2="12" y2="19"/>
        <line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
      <span>${this.translationService.t('map.addToiletHere')}</span>
    `;

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.infoWindow?.close();
      this.infoWindowMode = null;
      this.mapCreate.emit(coords);
    });

    container.appendChild(btn);
    return container;
  }

  private handlePoiClick(placeId: string, latLng: google.maps.LatLng): void {
    if (!this.googleMap || !this.infoWindow) return;

    const requestId = ++this.poiRequestCounter;
    const fallbackLat = latLng.lat();
    const fallbackLon = latLng.lng();

    const loadingEl = document.createElement('div');
    loadingEl.className = 'p-2 text-xs text-gray-500 dark:text-gray-300 font-sans';
    loadingEl.textContent = this.translationService.t('common.loading');

    this.infoWindowMode = 'poi';
    this.infoWindow.setContent(loadingEl);
    this.infoWindow.setOptions({ disableAutoPan: true });
    this.infoWindow.setPosition(latLng);
    this.infoWindow.open({
      map: this.googleMap
    });

    const showFallback = () => {
      if (requestId !== this.poiRequestCounter || !this.googleMap || !this.infoWindow) return;
      const fallbackPlace: NearbyPlaceOption = {
        placeId,
        name: '',
        lat: fallbackLat,
        lon: fallbackLon
      };
      const url = this.buildGoogleMapsPlaceUrl(placeId, '', fallbackLat, fallbackLon);
      this.infoWindowMode = 'poi';
      this.infoWindow.setContent(
        this.createPoiInfoWindowContent(fallbackPlace, url, { lat: fallbackLat, lon: fallbackLon })
      );
      this.infoWindow.open({ map: this.googleMap });
    };

    if (typeof google === 'undefined' || !google.maps.places?.PlacesService) {
      showFallback();
      return;
    }

    try {
      const service = new google.maps.places.PlacesService(this.googleMap);
      service.getDetails(
        {
          placeId,
          fields: ['place_id', 'name', 'formatted_address', 'vicinity', 'geometry', 'opening_hours', 'url']
        },
        (result, status) => {
          if (requestId !== this.poiRequestCounter || !this.googleMap || !this.infoWindow) return;

          if (status === google.maps.places.PlacesServiceStatus.OK && result) {
            const lat = result.geometry?.location?.lat() ?? fallbackLat;
            const lon = result.geometry?.location?.lng() ?? fallbackLon;
            const name = result.name || '';
            const formattedAddress = result.formatted_address || result.vicinity || undefined;
            const vicinity = result.vicinity || formattedAddress;
            const openingHours = this.parsePlaceOpeningHours(result.opening_hours?.periods);
            const googleMapsUrl = result.url || this.buildGoogleMapsPlaceUrl(placeId, name, lat, lon);

            const place: NearbyPlaceOption = {
              placeId: result.place_id || placeId,
              name,
              vicinity,
              formattedAddress,
              lat,
              lon,
              openingHours
            };

            this.infoWindowMode = 'poi';
            this.infoWindow.setContent(this.createPoiInfoWindowContent(place, googleMapsUrl, { lat, lon }));
            this.infoWindow.setPosition({ lat, lng: lon });
            this.infoWindow.open({ map: this.googleMap });
          } else {
            showFallback();
          }
        }
      );
    } catch {
      showFallback();
    }
  }

  private buildGoogleMapsPlaceUrl(placeId: string, name: string, lat: number, lon: number): string {
    const query = encodeURIComponent(name || `${lat},${lon}`);
    return `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${encodeURIComponent(placeId)}`;
  }

  private parsePlaceOpeningHours(rawPeriods: any[] | undefined): GooglePlacesPeriod[] | undefined {
    if (!Array.isArray(rawPeriods) || rawPeriods.length === 0) {
      return undefined;
    }

    const parsePoint = (pt: any) => {
      if (!pt) return { day: 0, hour: 0, minute: 0 };
      const day = pt.day ?? 0;
      const hour =
        pt.hour ??
        pt.hours ??
        (typeof pt.time === 'string' ? parseInt(pt.time.slice(0, 2), 10) : 0);
      const minute =
        pt.minute ??
        pt.minutes ??
        (typeof pt.time === 'string' ? parseInt(pt.time.slice(2, 4), 10) : 0);
      return { day, hour, minute };
    };

    return rawPeriods.map((p: any) => ({
      open: parsePoint(p.open),
      close: p.close ? parsePoint(p.close) : null
    }));
  }

  private createPoiInfoWindowContent(
    place: NearbyPlaceOption,
    googleMapsUrl: string,
    coords: Coordinates
  ): HTMLElement {
    const container = document.createElement('div');
    container.className = 'p-1.5 max-w-[260px] text-left font-sans select-text';

    if (place.name) {
      const headlineEl = document.createElement('div');
      headlineEl.className = 'font-bold text-sm text-gray-900 dark:text-white leading-tight mb-1';
      headlineEl.textContent = place.name;
      container.appendChild(headlineEl);
    }

    const address = place.formattedAddress || place.vicinity;
    if (address) {
      const addressEl = document.createElement('div');
      addressEl.className = 'text-xs text-gray-600 dark:text-gray-300 leading-snug mb-2';
      addressEl.textContent = address;
      container.appendChild(addressEl);
    }

    const mapsLink = document.createElement('a');
    mapsLink.href = googleMapsUrl;
    mapsLink.target = '_blank';
    mapsLink.rel = 'noopener noreferrer';
    mapsLink.className =
      'inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline mb-2.5';
    mapsLink.textContent = this.translationService.t('map.viewOnGoogleMaps');
    const extIcon = document.createElement('span');
    extIcon.setAttribute('aria-hidden', 'true');
    extIcon.innerHTML = '&#8599;';
    mapsLink.appendChild(extIcon);
    container.appendChild(mapsLink);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-semibold text-xs rounded-xl shadow-md transition-all cursor-pointer select-none';
    btn.innerHTML = `
      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <line x1="12" y1="5" x2="12" y2="19"/>
        <line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
      <span>${this.translationService.t('nav.addToilet')}</span>
    `;

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.poiRequestCounter++;
      this.infoWindow?.close();
      this.infoWindowMode = null;
      this.mapCreate.emit({ lat: coords.lat, lon: coords.lon, place });
    });

    container.appendChild(btn);
    return container;
  }

  private updateActiveInfoWindow(): void {
    if (!this.googleMap || typeof google === 'undefined' || !this.infoWindow) return;

    if (!this.selectedToilet) {
      if (this.infoWindowMode === 'toilet') {
        this.infoWindow.close();
        this.infoWindowMode = null;
      }
      return;
    }

    this.poiRequestCounter++;
    this.infoWindowMode = 'toilet';
    const content = this.createInfoWindowContent(this.selectedToilet);
    this.infoWindow.setContent(content);
    this.infoWindow.setOptions({ disableAutoPan: true });

    const marker = this.markersMap.get(this.selectedToilet.id);
    if (marker) {
      this.infoWindow.open({
        anchor: marker,
        map: this.googleMap
      });
    } else {
      this.infoWindow.setPosition({
        lat: this.selectedToilet.lat,
        lng: this.selectedToilet.lon
      });
      this.infoWindow.open({
        map: this.googleMap
      });
    }
  }

  private updateUserMarker(): void {
    if (!this.googleMap || !this.userLocation || typeof google === 'undefined' || !google.maps.marker) return;

    const position = { lat: this.userLocation.lat, lng: this.userLocation.lon };

    if (!this.userMarker) {
      const el = document.createElement('div');
      el.className = 'user-location-marker';

      this.userMarker = new google.maps.marker.AdvancedMarkerElement({
        position,
        map: this.googleMap,
        content: el,
        title: 'Dein Standort',
        zIndex: 200
      });
    } else {
      this.userMarker.position = position;
    }
  }

  private updateSearchPlaceMarker(): void {
    if (!this.googleMap || typeof google === 'undefined' || !google.maps.marker?.AdvancedMarkerElement) return;

    if (!this.searchLocation) {
      if (this.searchPlaceMarker) {
        this.searchPlaceMarker.map = null;
        this.searchPlaceMarker = undefined;
      }
      return;
    }

    const position = { lat: this.searchLocation.lat, lng: this.searchLocation.lon };

    if (!this.searchPlaceMarker) {
      this.searchPlaceMarker = new google.maps.marker.AdvancedMarkerElement({
        position,
        map: this.googleMap,
        title: this.searchLocation.name || '',
        zIndex: 50
      });
    } else {
      this.searchPlaceMarker.position = position;
      this.searchPlaceMarker.title = this.searchLocation.name || '';
      if (!this.searchPlaceMarker.map) {
        this.searchPlaceMarker.map = this.googleMap;
      }
    }
  }

  private clearAllMarkers(): void {
    this.markersMap.forEach((m) => {
      m.map = null;
    });
    this.markersMap.clear();

    this.summaryRectangles.forEach((rect) => {
      rect.setMap(null);
    });
    this.summaryRectangles.clear();

    if (this.userMarker) {
      this.userMarker.map = null;
      this.userMarker = undefined;
    }

    if (this.searchPlaceMarker) {
      this.searchPlaceMarker.map = null;
      this.searchPlaceMarker = undefined;
    }
  }

  fitSummaryBounds(bounds: SummaryBounds): void {
    if (!this.googleMap) return;
    this.googleMap.fitBounds({
      south: bounds.south,
      west: bounds.west,
      north: bounds.north,
      east: bounds.east
    });
  }

  toggleMapType(): void {
    if (!this.googleMap) return;
    const nextSat = !this.isSatellite();
    this.isSatellite.set(nextSat);
    this.googleMap.setMapTypeId(
      nextSat ? google.maps.MapTypeId.HYBRID : google.maps.MapTypeId.ROADMAP
    );
  }

  centerOnUser(): void {
    if (!this.googleMap) return;
    if (this.userLocation) {
      this.googleMap.panTo({
        lat: this.userLocation.lat,
        lng: this.userLocation.lon
      });
      this.googleMap.setZoom(16);
    }
  }

  onAddRestroomAtCenter(): void {
    if (!this.googleMap) return;
    const center = this.googleMap.getCenter();
    if (center) {
      this.mapCreate.emit({ lat: center.lat(), lon: center.lng() });
    }
  }
}
