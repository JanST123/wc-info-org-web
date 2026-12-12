import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Coordinates, LocationService } from '../../core/services/location.service';
import {
  AddToiletPayload,
  GooglePlacesPeriod,
  NearbyPlaceOption,
  Toilet,
  UpdateToiletPayload
} from '../../core/models/toilet.model';
import { WcInfoApiService } from '../../core/services/wc-info-api.service';
import { GoogleMapsLoaderService } from '../../core/services/google-maps-loader.service';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { TranslationService } from '../../core/services/translation.service';
import { PhotoLegalModalComponent } from '../photo-upload/photo-legal-modal.component';
import confetti from 'canvas-confetti';
import * as exifr from 'exifr';

export type WizardStepId =
  | 'place_id'
  | 'name'
  | 'sensor_location'
  | 'map_location'
  | 'gender_separated'
  | 'wheelchair'
  | 'euro_key'
  | 'changing_table'
  | 'address'
  | 'opening_hours'
  | 'public_accessible'
  | 'accessible_outside'
  | 'storage_space'
  | 'photo'
  | 'comment'
  | 'success';

export type { NearbyPlaceOption } from '../../core/models/toilet.model';

import { EuroKeyModalComponent } from '../../shared/components/euro-key-modal/euro-key-modal.component';

export interface OpeningHoursPeriodModel {
  days: number[];
  is247: boolean;
  openTime: string;
  closeTime: string;
}

@Component({
  selector: 'app-create-wizard',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, PhotoLegalModalComponent, EuroKeyModalComponent],
  templateUrl: './create-wizard.component.html'
})
export class CreateWizardComponent implements OnInit {
  private readonly api = inject(WcInfoApiService);
  private readonly locationService = inject(LocationService);
  private readonly mapsLoader = inject(GoogleMapsLoaderService);
  private readonly translationService = inject(TranslationService);

  readonly showEuroKeyModal = signal<boolean>(false);

  @Input() initialCoords: Coordinates | null = null;
  @Input() explicitCoords: boolean | null = null;
  @Input() initialPlace: NearbyPlaceOption | null = null;

  @Output() onCancel = new EventEmitter<void>();
  @Output() onCreated = new EventEmitter<Toilet>();

  @ViewChild('mapContainer') mapContainerRef?: ElementRef<HTMLDivElement>;

  // Dynamic step identifier
  readonly currentStepId = signal<WizardStepId>('place_id');
  private readonly hasInitialPlace = signal<boolean>(false);

  // Toilet creation persistence state
  readonly createdToiletId = signal<number | null>(null);
  readonly isSaved = computed(() => this.createdToiletId() !== null);

  // Places Search state (Step 1)
  readonly loadingNearbyPlaces = signal<boolean>(false);
  readonly nearbyPlaces = signal<NearbyPlaceOption[]>([]);
  readonly selectedPlace = signal<NearbyPlaceOption | null>(null);
  readonly selectedPlaceNoChoice = signal<boolean>(false);

  // Name (Step 2)
  name = '';

  // Sensor location (Step 3)
  readonly usedSensorLocation = signal<boolean | null>(null);

  // Map location (Step 4)
  readonly lat = signal<number>(52.520008);
  readonly lon = signal<number>(13.404954);
  private pickerMap?: google.maps.Map;
  private pickerMarker?: google.maps.Marker;

  // Gender separated (Step 5)
  readonly isGenderSeparated = signal<boolean | null>(null);
  readonly isUnisex = signal<boolean | null>(null);

  // Wheelchair (Step 6)
  readonly hasWheelchairAccess = signal<boolean | null>(null);

  // Euro Key (Step 7)
  readonly euroKey = signal<string | null>(null);

  // Changing Table
  readonly hasChangingTable = signal<boolean | null>(null);

  // Address (Step 8)
  address = '';

  // Opening Hours (Step 9)
  readonly knowsOpeningHours = signal<boolean | null>(null);
  readonly periods = signal<OpeningHoursPeriodModel[]>([
    {
      days: [1, 2, 3, 4, 5, 6, 0], // Monday - Sunday
      is247: false,
      openTime: '08:00',
      closeTime: '20:00'
    }
  ]);
  readonly configuredOpeningHours = signal<GooglePlacesPeriod[] | null>(null);

  readonly dayOptions = [
    { day: 1, label: 'Mo' },
    { day: 2, label: 'Di' },
    { day: 3, label: 'Mi' },
    { day: 4, label: 'Do' },
    { day: 5, label: 'Fr' },
    { day: 6, label: 'Sa' },
    { day: 0, label: 'So' }
  ];

  // Public Accessibility (Step 10)
  readonly publicAccessible = signal<boolean | null>(null);

  // Outside Access (Step 11)
  readonly accessibleOutsideOpeningTimes = signal<boolean | null>(null);

  // Storage Space (Step 12)
  readonly storageSpace = signal<string | null>(null);

  // Photos (Step 13)
  readonly showPhotoModal = signal<boolean>(false);
  readonly uploadedPhotosCount = signal<number>(0);

  readonly showMunicipalityMessageModal = signal<boolean>(false);

  // Comment (Step 14)
  comment = '';

  language = this.translationService.currentLang;

  // Dynamic step engine
  readonly activeSteps = computed<WizardStepId[]>(() => {
    const steps: WizardStepId[] = this.hasInitialPlace() ? ['name'] : ['place_id', 'name'];

    if (!this.explicitCoords) {
      steps.push('sensor_location');
    }

    // Map picker step: ONLY if NO place was selected in step 1 AND sensor was denied in step 3
    if (this.selectedPlace() === null && this.usedSensorLocation() === false) {
      steps.push('map_location');
    }

    steps.push('gender_separated', 'wheelchair');

    // Euro key step: ONLY if wheelchair access is YES
    if (this.hasWheelchairAccess() === true) {
      steps.push('euro_key');
    }

    // Changing table step: (after euro key question)
    steps.push('changing_table');

    // Address step: ONLY if NO place was selected in step 1
    if (this.selectedPlace() === null) {
      steps.push('address');
    }

    // Opening hours step: ONLY if NO place was selected OR selected place has no opening hours
    const placeHasHours = !!this.selectedPlace()?.openingHours && this.selectedPlace()!.openingHours!.length > 0;
    if (this.selectedPlace() === null || !placeHasHours) {
      steps.push('opening_hours');
    }

    steps.push(
      'public_accessible',
      'accessible_outside',
      'storage_space',
      'photo',
      'comment',
      'success'
    );

    return steps;
  });

  readonly totalQuestions = computed<number>(() => {
    return this.activeSteps().filter((s) => s !== 'success').length;
  });

  readonly currentStepNumber = computed<number>(() => {
    const index = this.activeSteps().indexOf(this.currentStepId());
    return index >= 0 ? index + 1 : 1;
  });

  readonly canGoBack = computed<boolean>(() => {
    const steps = this.activeSteps();
    const currentIndex = steps.indexOf(this.currentStepId());
    return currentIndex > 0 && this.currentStepId() !== 'success';
  });

  ngOnInit(): void {
    if (this.initialCoords) {
      this.lat.set(this.initialCoords.lat);
      this.lon.set(this.initialCoords.lon);
    }

    if (this.initialPlace) {
      this.hasInitialPlace.set(true);
      this.selectedPlace.set(this.initialPlace);
      this.selectedPlaceNoChoice.set(false);

      if (this.initialPlace.lat !== undefined && this.initialPlace.lon !== undefined && !this.explicitCoords) {
        this.lat.set(this.initialPlace.lat);
        this.lon.set(this.initialPlace.lon);
      }

      if (this.initialPlace.formattedAddress) {
        this.address = this.initialPlace.formattedAddress;
      } else if (this.initialPlace.vicinity) {
        this.address = this.initialPlace.vicinity;
      }

      this.currentStepId.set('name');
    } else {
      this.fetchNearbyPlaces();
    }
  }

  // --- Step 1: Nearby Places Search ---
  private async fetchNearbyPlaces(): Promise<void> {
    this.loadingNearbyPlaces.set(true);

    try {
      const response = await firstValueFrom(
        this.api.fetchNearestPlaces(this.lat(), this.lon(), 3)
      );

      const places = response?.places;
      if (Array.isArray(places) && places.length > 0) {
        const mapped: NearbyPlaceOption[] = places.slice(0, 3).map((r: any) => {
          let placeLat: number | undefined = undefined;
          if (typeof r.lat === 'number') {
            placeLat = r.lat;
          } else if (typeof r.lat === 'string' && !isNaN(parseFloat(r.lat))) {
            placeLat = parseFloat(r.lat);
          } else if (typeof r.location?.latitude === 'number') {
            placeLat = r.location.latitude;
          } else if (typeof r.location?.lat === 'number') {
            placeLat = r.location.lat;
          } else if (typeof r.location?.lat === 'function') {
            placeLat = r.location.lat();
          } else if (typeof r.geometry?.location?.lat === 'number') {
            placeLat = r.geometry.location.lat;
          } else if (typeof r.geometry?.location?.lat === 'function') {
            placeLat = r.geometry.location.lat();
          }

          let placeLon: number | undefined = undefined;
          if (typeof r.lon === 'number') {
            placeLon = r.lon;
          } else if (typeof r.lng === 'number') {
            placeLon = r.lng;
          } else if (typeof r.lon === 'string' && !isNaN(parseFloat(r.lon))) {
            placeLon = parseFloat(r.lon);
          } else if (typeof r.lng === 'string' && !isNaN(parseFloat(r.lng))) {
            placeLon = parseFloat(r.lng);
          } else if (typeof r.location?.longitude === 'number') {
            placeLon = r.location.longitude;
          } else if (typeof r.location?.lng === 'number') {
            placeLon = r.location.lng;
          } else if (typeof r.location?.lng === 'function') {
            placeLon = r.location.lng();
          } else if (typeof r.geometry?.location?.lng === 'number') {
            placeLon = r.geometry.location.lng;
          } else if (typeof r.geometry?.location?.lng === 'function') {
            placeLon = r.geometry.location.lng();
          }

          let dist: number | undefined = undefined;
          if (typeof r.distanceMeters === 'number') {
            dist = Math.round(r.distanceMeters);
          } else if (typeof r.distance_m === 'number') {
            dist = Math.round(r.distance_m);
          } else if (typeof r.distance_m === 'string' && !isNaN(parseFloat(r.distance_m))) {
            dist = Math.round(parseFloat(r.distance_m));
          } else if (placeLat !== undefined && placeLon !== undefined) {
            dist = Math.round(
              this.locationService.calculateDistance(this.lat(), this.lon(), placeLat, placeLon)
            );
          }

          const rawPeriods =
            r.regularOpeningHours?.periods ||
            r.regular_opening_hours?.periods ||
            r.openingHours?.periods ||
            r.opening_hours?.periods ||
            r.place_opening_hours ||
            r.periods;

          let openingHours: GooglePlacesPeriod[] | undefined = undefined;
          if (Array.isArray(rawPeriods) && rawPeriods.length > 0) {
            openingHours = rawPeriods.map((p: any) => {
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

              return {
                open: parsePoint(p.open),
                close: p.close ? parsePoint(p.close) : null
              };
            });
          }

          const name =
            typeof r.displayName === 'string'
              ? r.displayName
              : typeof r.displayName?.text === 'string'
              ? r.displayName.text
              : typeof r.name === 'string'
              ? r.name
              : '';

          const formattedAddress =
            r.formattedAddress || r.formatted_address || r.address || r.vicinity || '';

          return {
            placeId: r.place_id || r.placeId || r.id || '',
            name,
            vicinity: r.vicinity || formattedAddress,
            formattedAddress: formattedAddress || undefined,
            distanceMeters: dist,
            lat: placeLat,
            lon: placeLon,
            openingHours
          };
        });

        this.nearbyPlaces.set(mapped);
      } else {
        this.nearbyPlaces.set([]);
      }
    } catch (e) {
      console.error('Error loading nearest places from API', e);
      this.nearbyPlaces.set([]);
    } finally {
      this.loadingNearbyPlaces.set(false);
    }
  }

  selectPlace(place: NearbyPlaceOption): void {
    this.selectedPlace.set(place);
    this.selectedPlaceNoChoice.set(false);

    if (place.lat !== undefined && place.lon !== undefined) {
      // for explicit initial coords do not overwrite with place coords
      if (!this.explicitCoords) {
        this.lat.set(place.lat);
        this.lon.set(place.lon);
      }
    }

    if (place.formattedAddress) {
      this.address = place.formattedAddress;
    } else if (place.vicinity) {
      this.address = place.vicinity;
    }

    this.advanceToNextStep();
  }

  selectNoPlace(): void {
    this.selectedPlace.set(null);
    this.selectedPlaceNoChoice.set(true);
    this.advanceToNextStep();
  }

  // --- Step 3: Sensor Choice ---
  async handleSensorChoice(useSensor: boolean): Promise<void> {
    this.usedSensorLocation.set(useSensor);

    if (useSensor) {
      try {
        const pos = await this.locationService.getCurrentPosition();
        this.lat.set(pos.lat);
        this.lon.set(pos.lon);
      } catch {
        // Use initial coords fallback
      }
      this.advanceToNextStep();
    } else {
      this.advanceToNextStep();
      if (this.currentStepId() === 'map_location') {
        setTimeout(() => this.initPickerMap(), 150);
      }
    }
  }

  // --- Step 4: Map Location Picker ---
  private async initPickerMap(): Promise<void> {
    if (!this.mapContainerRef?.nativeElement) return;

    try {
      const g = await this.mapsLoader.load();
      const pos = { lat: this.lat(), lng: this.lon() };

      this.pickerMap = new g.maps.Map(this.mapContainerRef.nativeElement, {
        center: pos,
        zoom: 17,
        disableDefaultUI: true,
        zoomControl: true,
        gestureHandling: 'greedy'
      });

      this.pickerMarker = new g.maps.Marker({
        position: pos,
        map: this.pickerMap,
        draggable: true,
        animation: g.maps.Animation.DROP
      });

      this.pickerMarker.addListener('dragend', (evt: any) => {
        if (evt.latLng) {
          this.lat.set(evt.latLng.lat());
          this.lon.set(evt.latLng.lng());
        }
      });

      this.pickerMap.addListener('click', (evt: any) => {
        if (evt.latLng) {
          this.lat.set(evt.latLng.lat());
          this.lon.set(evt.latLng.lng());
          this.pickerMarker?.setPosition(evt.latLng);
        }
      });
    } catch {
      // Map error fallback
    }
  }

  advanceAfterMap(): void {
    this.advanceToNextStep();
  }

  // --- Step 5: Gender Separation ---
  setGender(separated: boolean): void {
    this.isGenderSeparated.set(separated);
    this.isUnisex.set(!separated);
    this.advanceToNextStep();
  }

  // --- Step 6: Wheelchair Access ---
  setWheelchair(hasAccess: boolean): void {
    this.hasWheelchairAccess.set(hasAccess);
    if (!hasAccess) {
      this.euroKey.set(null);
    }
    this.advanceToNextStep();
  }

  // --- Step 7: Euro Key ---
  setEuroKey(value: string): void {
    this.euroKey.set(value);
    this.advanceToNextStep();
  }

  // --- Step 8: Changing Table ---
  setChangingTable(hasTable: boolean): void {
    this.hasChangingTable.set(hasTable);
    this.persistBaselineAndAdvance();
  }

  // --- Milestone: Persistence (POST baseline creation) ---
  private persistBaselineAndAdvance(): void {
    if (this.createdToiletId()) {
      this.savePatchAndAdvance();
      return;
    }

    const payload: AddToiletPayload = {
      lat: this.lat(),
      lon: this.lon(),
      owner: this.selectedPlace()?.name || null,
      place_id: this.selectedPlace()?.placeId || null,
      name: this.name.trim() || null,
      public_accessible: this.publicAccessible() ?? true,
      has_wheelchair_access: this.hasWheelchairAccess() ?? false,
      has_changing_table: this.hasChangingTable() ?? false,
      is_gender_separated: this.isGenderSeparated() ?? false,
      is_unisex: this.isUnisex() ?? true,
      euro_key: this.euroKey() || null,
      address: this.selectedPlace()?.formattedAddress || null,
      place_opening_hours: this.selectedPlace()?.openingHours || null
    };

    this.api.addToilet(payload).subscribe({
      next: (res) => {
        this.createdToiletId.set(res.id);
        this.advanceToNextStep();
        this.checkAndPreloadAddress();
      },
      error: () => {
        // Fallback fake ID so user can still continue wizard offline
        this.createdToiletId.set(Date.now());
        this.advanceToNextStep();
        this.checkAndPreloadAddress();
      }
    });
  }

  private checkAndPreloadAddress(): void {
    if (!this.address && this.selectedPlace() === null) {
      this.reverseGeocode();
    }
  }

  private reverseGeocode(): void {
    if (typeof window !== 'undefined' && (window as any).google?.maps?.Geocoder) {
      const geocoder = new (window as any).google.maps.Geocoder();
      geocoder.geocode(
        { location: { lat: this.lat(), lng: this.lon() } },
        (results: any[], status: any) => {
          if (status === 'OK' && results && results[0]?.formatted_address) {
            this.address = results[0].formatted_address;
          }
        }
      );
    }
  }

  // --- Step 8: Address Confirmation ---
  saveAddressAndNext(): void {
    this.savePatchAndAdvance();
  }

  skipAddressAndNext(): void {
    this.address = '';
    this.advanceToNextStep();
  }

  // --- Step 9: Opening Hours ---
  addPeriod(): void {
    this.periods.update((list) => [
      ...list,
      {
        days: [6, 0], // Sa, So by default for second period
        is247: false,
        openTime: '10:00',
        closeTime: '18:00'
      }
    ]);
  }

  removePeriod(index: number): void {
    if (this.periods().length > 1) {
      this.periods.update((list) => list.filter((_, i) => i !== index));
    }
  }

  toggleDayForPeriod(periodIndex: number, day: number): void {
    this.periods.update((list) =>
      list.map((p, i) => {
        if (i !== periodIndex) return p;
        const days = [...p.days];
        const idx = days.indexOf(day);
        if (idx >= 0) {
          if (days.length > 1) {
            days.splice(idx, 1);
          }
        } else {
          days.push(day);
        }
        return { ...p, days };
      })
    );
  }

  toggle247ForPeriod(periodIndex: number): void {
    this.periods.update((list) =>
      list.map((p, i) => {
        if (i !== periodIndex) return p;
        return { ...p, is247: !p.is247 };
      })
    );
  }

  updatePeriodTime(periodIndex: number, field: 'openTime' | 'closeTime', value: string): void {
    this.periods.update((list) =>
      list.map((p, i) => {
        if (i !== periodIndex) return p;
        return { ...p, [field]: value };
      })
    );
  }

  skipOpeningHours(): void {
    this.configuredOpeningHours.set(null);
    this.advanceToNextStep();
  }

  saveOpeningHoursAndNext(): void {
    const periods: GooglePlacesPeriod[] = [];

    for (const p of this.periods()) {
      if (p.is247) {
        for (const day of p.days) {
          periods.push({
            open: { day, hour: 0, minute: 0 },
            close: null
          });
        }
      } else {
        const [hOpen, mOpen] = (p.openTime || '08:00').split(':').map((n) => parseInt(n, 10) || 0);
        const [hClose, mClose] = (p.closeTime || '20:00').split(':').map((n) => parseInt(n, 10) || 0);

        for (const day of p.days) {
          periods.push({
            open: { day, hour: hOpen, minute: mOpen },
            close: { day, hour: hClose, minute: mClose }
          });
        }
      }
    }

    this.configuredOpeningHours.set(periods);
    this.savePatchAndAdvance();
  }

  // --- Step 10: Public Accessibility ---
  setPublicAccessible(value: boolean): void {
    this.publicAccessible.set(value);
    this.savePatchAndAdvance();
  }

  // --- Step 11: Outside Access ---
  setOutsideAccess(value: boolean): void {
    this.accessibleOutsideOpeningTimes.set(value);
    this.savePatchAndAdvance();
  }

  // --- Step 12: Storage Space ---
  setStorageSpace(value: string | null): void {
    this.storageSpace.set(value);
    this.savePatchAndAdvance();
  }

  // --- Step 13: Photos ---
  @ViewChild('directPhotoInput') directPhotoInputRef?: ElementRef<HTMLInputElement>;
  readonly isUploadingDirectPhoto = signal<boolean>(false);

  triggerPhotoUpload(): void {
    let isConfirmed = false;
    try {
      isConfirmed = localStorage.getItem('wc_photo_legal_confirmed') === 'true';
    } catch {
      // Ignore
    }

    if (isConfirmed) {
      this.directPhotoInputRef?.nativeElement?.click();
    } else {
      this.showPhotoModal.set(true);
    }
  }

  async onDirectPhotoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const file = input.files[0];
    const toiletId = this.createdToiletId() || undefined;
    this.isUploadingDirectPhoto.set(true);

    let exifDataString: string | undefined;
    let fixedGeo: { lat: number; lon: number } | undefined;

    try {
      const parsed = await exifr.parse(file, { gps: true });
      if (parsed) {
        exifDataString = JSON.stringify(parsed);
        if (parsed.latitude && parsed.longitude) {
          fixedGeo = { lat: parsed.latitude, lon: parsed.longitude };
        }
      }
    } catch {
      // Ignore exif parse error
    }

    this.api.uploadPhoto(file, toiletId, exifDataString, fixedGeo).subscribe({
      next: () => {
        this.isUploadingDirectPhoto.set(false);
        this.uploadedPhotosCount.update((c) => c + 1);
        input.value = '';
      },
      error: (err) => {
        this.isUploadingDirectPhoto.set(false);
        input.value = '';
        console.error('Direct photo upload failed:', err);
      }
    });
  }

  onPhotoUploaded(data: { url: string; thumbUrl?: string; filename: string }): void {
    this.uploadedPhotosCount.update((c) => c + 1);
    this.showPhotoModal.set(false);
  }

  // --- Universal Step Navigation & Subsequent PATCH Updates ---
  nextStep(): void {
    if (this.createdToiletId()) {
      this.savePatchAndAdvance();
    } else {
      this.advanceToNextStep();
    }
  }

  prevStep(): void {
    const steps = this.activeSteps();
    const currentIndex = steps.indexOf(this.currentStepId());
    if (currentIndex > 0) {
      this.currentStepId.set(steps[currentIndex - 1]);
    }
  }

  private advanceToNextStep(): void {
    const steps = this.activeSteps();
    const currentIndex = steps.indexOf(this.currentStepId());
    if (currentIndex >= 0 && currentIndex < steps.length - 1) {
      const nextStepId = steps[currentIndex + 1];
      this.currentStepId.set(nextStepId);

      if (nextStepId === 'success') {
        this.triggerConfetti();
      }
    }
  }

  private savePatchAndAdvance(): void {
    const toiletId = this.createdToiletId();
    if (toiletId) {
      const payload: UpdateToiletPayload = {
        lat: this.lat(),
        lon: this.lon(),
        name: this.name.trim() || null,
        owner: this.selectedPlace()?.name || null,
        euro_key: this.euroKey() || null,
        is_gender_separated: this.isGenderSeparated() ?? false,
        is_unisex: this.isUnisex() ?? true,
        has_wheelchair_access: this.hasWheelchairAccess() ?? false,
        has_changing_table: this.hasChangingTable() ?? false,
        public_accessible: this.publicAccessible() ?? true,
        accessible_outside_opening_times: this.accessibleOutsideOpeningTimes() ?? false,
        storage_space: this.storageSpace(),
        address: this.address.trim() || this.selectedPlace()?.formattedAddress || null,
        place_opening_hours: this.configuredOpeningHours() || this.selectedPlace()?.openingHours || null,
        comment: this.comment.trim() || null
      };

      this.api.updateToilet(toiletId, payload).subscribe();
    }

    this.advanceToNextStep();
  }

  triggerConfetti(): void {
    try {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 }
      });
    } catch {
      // Ignore
    }
  }

  finishDirectly(): void {
    this.currentStepId.set('success');
    this.triggerConfetti();
  }

  handleClose(): void {
    if (this.isSaved()) {
      this.onComplete();
    } else {
      this.onCancel.emit();
    }
  }

  onComplete(): void {
    const created: Toilet = {
      id: this.createdToiletId() || Date.now(),
      name: this.name.trim() || 'Öffentliche Toilette',
      owner: this.selectedPlace()?.name || null,
      lat: this.lat(),
      lon: this.lon(),
      placeId: this.selectedPlace()?.placeId || null,
      publicAccessible: this.publicAccessible() ?? true,
      hasWheelchairAccess: this.hasWheelchairAccess() ?? false,
      hasChangingTable: this.hasChangingTable() ?? false,
      euroKey: this.euroKey() || null,
      isUnisex: this.isUnisex() ?? true,
      isGenderSeparated: this.isGenderSeparated() ?? false,
      storageSpace: this.storageSpace(),
      address: this.address.trim() || this.selectedPlace()?.formattedAddress || null,
      placeOpeningHours: this.configuredOpeningHours() || this.selectedPlace()?.openingHours || null,
      accessibleOutsideOpeningTimes: this.accessibleOutsideOpeningTimes() ?? false,
      comment: this.comment.trim() || null,
      photos: []
    };

    this.onCreated.emit(created);
  }

  onOpenMunicipalityMessage() {
    this.showMunicipalityMessageModal.set(true);
  }

  sendMunicipalityEmail() {
    const subject = encodeURIComponent(this.translationService.t('createWizard.municipalityEmail.subject'));
    const mailtoLink = `mailto:hi@wc-info.org?subject=${subject}`;
    window.location.href = mailtoLink;
  }
}
