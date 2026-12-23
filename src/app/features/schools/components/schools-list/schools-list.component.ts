import { Component, OnInit, TemplateRef, ViewChild, inject } from '@angular/core';
import { School, SchoolResponse } from '../../../../core/models/school.model';
import { SchoolService } from '../../services/school.service';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { ToastService } from '../../../../shared/components/ui/toast/toast.service';
import { FilterParams } from '../../../../core/models/filterParams.model';
import { District, DistrictResponse } from '../../../../core/models/district.model';
import { DistrictService } from '../../../districts/services/district.service';
import { ResponseHandlerUtil } from '../../../../core/utils/response-handler.util';
import { runStatsUpdate } from '../../../../core/utils/stats-update.util';
import { Dialog } from '@angular/cdk/dialog';
import { ConfirmDialogComponent } from '../../../../shared/components/dialogs/confirm-dialog/confirm-dialog.component';
import { AuthService } from '../../../../core/services/auth.service';
import { SchoolEditingDialogComponent } from '../school-editing/school-editing-dialog.component';
import { ResponseFromBackend } from '../../../../core/models/response.model';
import { LucideAngularModule, Plus, RefreshCw, Trash2, Upload, ArrowLeft, Trash, Download } from 'lucide-angular';
import { ListLayoutComponent, ActionButton, BackButton } from '../../../../shared/components/ui/list-layout/list-layout.component';
import { DataTableComponent, TableColumn, TableAction, PaginationEvent } from '../../../../shared/components/ui/data-table/data-table.component';
import { TABLE_PAGE_SIZE_DEFAULT, TABLE_EXPORT_PAGE_SIZE } from '../../../../shared/components/ui/data-table/table-defaults';
import { ExcelService } from '../../../../core/services/excel.service';
import { FilterPanelComponent } from '../../../../shared/components/ui/filter-panel/filter-panel.component';
import { FullscreenPanelComponent } from '../../../../shared/components/ui/fullscreen-panel/fullscreen-panel.component';
import { SelectComponent, SelectOption } from '../../../../shared/components/ui/form-controls/select/select.component';
import { FileUploadErrorsDialogComponent, FileUploadErrorsData } from '../../../../shared/components/file-upload-errors-dialog/file-upload-errors-dialog.component';
import { ProfileChangeService } from '../../../../core/services/profile-change.service';

@Component({
    selector: 'app-schools-list',
    imports: [
    FormsModule,
    RouterModule,
    LucideAngularModule,
    ListLayoutComponent,
    DataTableComponent,
    FullscreenPanelComponent,
    FilterPanelComponent,
    SelectComponent
],
    templateUrl: './schools-list.component.html',
    styleUrls: ['./schools-list.component.scss']
})
export class SchoolsListComponent implements OnInit {
    schools: School[] = [];
    districts: District[] = [];
    isLoading = false;
    hasError = false;
    errorMessage = '';

    // Pagination
    totalCount = 0;
    pageSize = TABLE_PAGE_SIZE_DEFAULT;
    pageIndex = 0;
    tableFullscreen = false;

    // Sorting
    sortColumn = 'name';
    sortDirection: 'asc' | 'desc' = 'asc';

    // Navigation & Filters
    districtId?: string; // ID района из маршрута для фильтрации
    selectedDistrictIds: string[] = [];
    districtOptions: SelectOption[] = [];
    searchString = '';
    private loadSubscription?: Subscription;

    /** Фильтр «скрытые / показываемые məktəb» — только для admin-подобных ролей
     *  (FIXES п.8 от 04.09.2026), чтобы вернуть ошибочно скрытую школу обратно. */
    selectedVisibility: 'all' | 'hidden' | 'shown' = 'all';
    readonly visibilityOptions: SelectOption[] = [
        { value: 'all', label: 'Hamısı' },
        { value: 'hidden', label: 'Yalnız gizlədilən məktəblər' },
        { value: 'shown', label: 'Yalnız göstərilən məktəblər' }
    ];

    // Table configuration
    @ViewChild('nameCell', { static: true }) nameCellTemplate!: TemplateRef<any>;

    get tableColumns(): TableColumn[] {
        return [
            { key: 'code', label: 'Məktəb kodu', sortable: true, type: 'text' },
            { key: 'name', label: 'Məktəb adı', sortable: true, cellTemplate: this.nameCellTemplate },
            { key: 'district.name', label: 'Təhsil sektoru', sortable: true, type: 'text' },
            { key: 'studentCount', label: 'Şagird sayı', sortable: true, type: 'number', align: 'center' }
        ];
    }

    // Пусто: клик по строке ведёт на профиль (PROFILES_V2_TASK.md §3.1), редактирование
    // переехало на страницу профиля (SchoolProfileComponent::openEditDialog).
    tableActions: TableAction[] = [];

    actionButtons: ActionButton[] = [];
    backButton?: BackButton;

    // Icons
    readonly Plus = Plus;
    readonly RefreshCw = RefreshCw;
    readonly Upload = Upload;
    readonly ArrowLeft = ArrowLeft;
    readonly Trash = Trash;
    readonly Download = Download;

    isUpdatingStats = false;
    isExporting = false;

    private excelService = inject(ExcelService);

    /** Точка-маркер «есть неподтверждённые данные» (BASE_FIXES_TASK.md §2.7) — только у
     *  admin-подобных ролей, endpoint /pending-ids отдаёт 403 всем остальным. */
    pendingSchoolIds = new Set<number>();

    constructor(
        private schoolService: SchoolService,
        private districtService: DistrictService,
        private authService: AuthService,
        private toastService: ToastService,
        private dialog: Dialog,
        private route: ActivatedRoute,
        private router: Router,
        private profileChangeService: ProfileChangeService
    ) {}

    private loadPendingMarkers(): void {
        if (!this.authService.isAdminOrSuperAdmin()) return;
        this.profileChangeService.pendingIds('school').subscribe({
            next: (ids) => { this.pendingSchoolIds = new Set(ids); },
            error: () => {}
        });
    }

    ngOnInit(): void {
        // Check if we're viewing schools for a specific district
        this.route.params.subscribe(params => {
            this.districtId = params['id'];
            if (this.districtId) {
                this.selectedDistrictIds = [this.districtId];
            }
            // Setup buttons after we know if districtId exists
            this.setupActionButtons();
        });

        // KICIK_DUZELISLER_2026-09-11 п.3a: разовое чтение snapshot вместо подписки на
        // queryParams — теперь сами пишем фильтры в URL (syncStateToUrl), и подписка
        // повторно триггеровалась бы на каждую свою же запись.
        const queryParams = this.route.snapshot.queryParams;
        if (queryParams['schoolPage'] !== undefined) {
            this.pageIndex = parseInt(queryParams['schoolPage']) || 0;
        }
        if (queryParams['schoolPageSize'] !== undefined) {
            this.pageSize = parseInt(queryParams['schoolPageSize']) || TABLE_PAGE_SIZE_DEFAULT;
        }
        // Restore district selection — только если район не зафиксирован маршрутом
        // districts/:id/schools (иначе query-параметр не должен перебивать :id).
        if (!this.districtId && queryParams['selectedDistrictIds']) {
            this.selectedDistrictIds = queryParams['selectedDistrictIds'].split(',').filter((id: string) => id.trim() !== '');
        }
        if (queryParams['visibility'] === 'hidden' || queryParams['visibility'] === 'shown') {
            this.selectedVisibility = queryParams['visibility'];
        }
        this.searchString = queryParams['search'] || '';
        if (queryParams['sortColumn']) {
            this.sortColumn = queryParams['sortColumn'];
        }
        if (queryParams['sortDirection'] === 'asc' || queryParams['sortDirection'] === 'desc') {
            this.sortDirection = queryParams['sortDirection'];
        }

        this.loadDistricts();
        this.loadSchools();
        this.loadPendingMarkers();
    }

    /** Пишем состояние фильтров/пагинации/сортировки в URL при каждом изменении
     *  (replaceUrl — чтобы не засорять историю переходов), тогда goBack() → location.back()
     *  сам восстановит страницу такой же, какой её оставили (KICIK_DUZELISLER_2026-09-11 п.3a). */
    private syncStateToUrl(): void {
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: {
                selectedDistrictIds: this.districtId ? undefined : (this.selectedDistrictIds.length ? this.selectedDistrictIds.join(',') : undefined),
                visibility: this.selectedVisibility === 'all' ? undefined : this.selectedVisibility,
                search: this.searchString || undefined,
                schoolPage: this.pageIndex || undefined,
                schoolPageSize: this.pageSize === TABLE_PAGE_SIZE_DEFAULT ? undefined : this.pageSize,
                sortColumn: this.sortColumn === 'name' ? undefined : this.sortColumn,
                sortDirection: this.sortDirection === 'asc' ? undefined : this.sortDirection,
            },
            queryParamsHandling: 'merge',
            replaceUrl: true,
        });
    }

    private setupActionButtons(): void {
        this.actionButtons = [];

        // Setup back button - always show it
        this.backButton = {
            show: true,
            action: () => this.goBack()
        };

        if (this.authService.canCreateSchools()) {
            this.actionButtons.push({
                label: 'Məktəb əlavə et',
                icon: this.Plus,
                action: () => this.openAddSchoolDialog(),
                variant: 'primary'
            });
        }

        if (this.isAdminOrSuperAdmin()) {
            this.actionButtons.push(
                {
                    label: 'Fayldan əlavə et',
                    icon: this.Upload,
                    action: () => this.onFileUpload(),
                    variant: 'secondary'
                },
                // {
                //     label: 'Reytinqləri yenilə',
                //     icon: this.RefreshCw,
                //     action: () => this.onUpdateSchoolsStats(),
                //     variant: 'secondary'
                // }
            );
        }

        if (this.isAdminOrSuperAdmin()) {
            this.actionButtons.push({
                label: this.isExporting ? 'Yüklənir...' : 'Excel-ə eksport et',
                icon: this.Download,
                action: () => this.exportToExcel(),
                variant: 'secondary',
                loading: this.isExporting,
                disabled: this.isExporting
            });
        }

        if (this.authService.canDeleteSchools() && this.isAdminOrSuperAdmin()) {
            this.actionButtons.push({
                label: 'Ekranda olanları sil',
                icon: this.Trash,
                action: () => this.onAllSchoolsDelete(),
                variant: 'secondary',
                showOnHover: true
            });
        }
    }

    isAdminOrSuperAdmin(): boolean {
        return this.authService.isAdminOrSuperAdmin();
    }

    /** Разрешаем фильтр по видимости superadmin/admin/moderator — тем же ролям, что уже
     *  могут редактировать məktəb (RBAC-матрица одна на всё приложение). */
    get canFilterByVisibility(): boolean {
        return this.authService.canEditSchools();
    }

    loadDistricts(): void {
        const params: FilterParams = {
            page: 1,
            size: 1000,
            sortColumn: 'name',
            sortDirection: 'asc'
        };

        this.districtService.getDistricts(params).subscribe({
            next: (response: DistrictResponse) => {
                this.districts = ResponseHandlerUtil.extractData<District[]>(response) || [];
                this.districtOptions = this.districts.map(district => ({
                    value: district.id,
                    label: district.name
                }));
            },
            error: (err: any) => {
                console.error('Error loading districts:', err);
            }
        });
    }

    /** Nothing to choose when the route or the role already fixes the district. */
    get showScopeFilters(): boolean {
        return !this.districtId
            && !['districtRepresenter', 'schoolDirector', 'teacher'].includes(this.authService.getRole() ?? '');
    }

    /** Filters that differ from the default; the district fixed by the route is not one of them. */
    get activeFilterCount(): number {
        return (!this.districtId && this.selectedDistrictIds.length > 0 ? 1 : 0)
            + (this.selectedVisibility !== 'all' ? 1 : 0);
    }

    onSearchChange(search: string): void {
        this.searchString = search;
        this.onFilterChange();
    }

    clearFilters(): void {
        this.selectedDistrictIds = this.districtId ? [this.districtId] : [];
        this.selectedVisibility = 'all';
        this.searchString = '';
        this.onFilterChange();
    }

    onFilterChange(): void {
        this.pageIndex = 0;
        this.syncStateToUrl(); // KICIK_DUZELISLER_2026-09-11 п.3a
        this.loadSchools();
    }

    onUpdateSchoolsStats(): void {
        runStatsUpdate(this.schoolService.updateSchoolsStats(), {
            setUpdating: v => { this.isUpdatingStats = v; },
            onSuccess: () => this.loadSchools(),
            toastService: this.toastService,
            onToggle: () => this.setupActionButtons()
        });
    }

    openAddSchoolDialog(): void {
        const dialogRef = this.dialog.open<any>(SchoolEditingDialogComponent, {
          width: '1000px',
          data: {
            school: null,
            isEditing: false,
            canDelete: false
          },
        });

        dialogRef.closed.subscribe((result) => {
            if (result?.action === 'save') {
                this.isLoading = true;
                this.schoolService.createSchool(result.data).subscribe({
                    next: (response: ResponseFromBackend) => {
                        const newSchool = ResponseHandlerUtil.extractData<School>(response);
                        // Добавляем новую школу в начало списка
                        this.schools = [newSchool, ...this.schools];
                        this.totalCount++;
                        this.isLoading = false;
                        this.toastService.show(response.message || 'Məktəb uğurla yaradıldı', 'success');
                    },
                    error: (error) => {
                        this.isLoading = false;
                        this.toastService.show(error.error.message, 'error');
                    }
                });
            }
        });
    }

    /** Filters + sort of the on-screen table, shared by the page load and the Excel export. */
    private buildFilterParams(): FilterParams {
        return {
            districtIds: this.selectedDistrictIds.join(","),
            search: this.searchString || undefined,
            active: this.selectedVisibility === 'all' ? undefined : this.selectedVisibility === 'shown',
            sortColumn: this.sortColumn,
            sortDirection: this.sortDirection
        };
    }

    loadSchools(): void {
        const params: FilterParams = {
            ...this.buildFilterParams(),
            page: this.pageIndex + 1,
            size: this.pageSize
        };

        this.isLoading = true;
        this.hasError = false;
        this.loadSubscription?.unsubscribe(); // a slower earlier search must not overwrite this one
        this.loadSubscription = this.schoolService.getSchools(params)
        .subscribe({
            next: (data: SchoolResponse) => {
                this.schools = data.data;
                this.totalCount = data.totalCount;
                this.isLoading = false;
            },
            error: (err: any) => {
                this.isLoading = false;
                this.hasError = true;
                this.errorMessage = `Error fetching schools: ${err.message}`;
            }
        });
    }

    /** Справочник школ по текущим фильтрам — все страницы одним запросом (TABLE_EXPORT_PAGE_SIZE),
     *  как экспорт годовых вкладок в /stats. */
    exportToExcel(): void {
        if (this.isExporting) return;
        this.setExporting(true);
        this.schoolService.getSchools({ ...this.buildFilterParams(), page: 1, size: TABLE_EXPORT_PAGE_SIZE })
            .subscribe({
                next: (data: SchoolResponse) => {
                    this.setExporting(false);
                    const rows = this.excelService.formatSchoolDirectory(data.data || [], this.canFilterByVisibility);
                    this.excelService.downloadDirectory(rows, 'Məktəblər', 'mektebler');
                },
                error: (err: any) => {
                    this.setExporting(false);
                    this.toastService.show(err?.error?.message ?? 'Excel yaradılarkən xəta baş verdi', 'error');
                }
            });
    }

    /** list-layout is OnPush — the button array has to be rebuilt, not mutated, to show the spinner. */
    private setExporting(value: boolean): void {
        this.isExporting = value;
        this.setupActionButtons();
    }

    /** Единственная навигация со строки (PROFILES_V2_TASK.md §3.1) — редактирование, удаление
     *  и просмотр учителей школы теперь живут на самом профиле. */
    onSchoolProfile(school: School): void {
        this.router.navigate(['/schools', school.id, 'profile']);
    }

    goBack(): void {
        this.route.queryParams.subscribe(params => {
            const queryParams: any = {};

            // Preserve pagination
            if (params['districtPage'] !== undefined) {
                queryParams.districtPage = params['districtPage'];
            }
            if (params['districtPageSize'] !== undefined) {
                queryParams.districtPageSize = params['districtPageSize'];
            }

            // Check if we came from districts (either via route param or query param)
            const fromDistrictId = this.districtId || params['fromDistrictId'];

            if (fromDistrictId) {
                // Go back to districts LIST, not to specific district's schools
                this.router.navigate(['/districts'], { queryParams });
            } else {
                // Otherwise, go to home page
                this.router.navigate(['/panel']);
            }
        });
    }

    onAllSchoolsDelete(): void {
        const confirmRef = this.dialog.open<any>(ConfirmDialogComponent, {
            width: '350px',
            data: {
                title: 'Silinməyə razılıq',
                text: 'Ekranda göstərilən bütün məktəbləri silmək istədiyinizdən əminsiniz mi?\n\nMəktəblər «Silinənlər» bölməsinə köçürüləcək və heç yerdə görünməyəcək. Bağlı layihə müəllimləri və şagirdlər də gizlədiləcək. Administrator onları bərpa edə bilər.'
            }
        });

        confirmRef.closed.subscribe((result: boolean) => {
            if (result) {
                const schoolIds = this.schools.map(s => s.id).join(",");
                this.schoolService.deleteSchools(schoolIds).subscribe({
                    next: (response) => {
                        this.loadSchools();
                        this.toastService.show('Məktəblər uğurla silindi', 'success');
                    },
                    error: (error) => {
                        console.error(error);
                        this.toastService.show(error?.error?.message || 'Xəta baş verdi', 'error');
                    }
                });
            }
        });
    }

    onFileUpload(): void {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.xlsx,.xls';
        input.style.display = 'none';

        input.onchange = (event: Event) => {
            const target = event.target as HTMLInputElement;
            if (target?.files?.length) {
                const file = target.files[0];
                this.schoolService.uploadFile(file).subscribe({
                    next: (response) => {
                        const validationErrors = response.validationErrors || {};

                        // Check if there are any validation errors
                        const hasErrors =
                            (validationErrors.incorrectSchoolCodes && validationErrors.incorrectSchoolCodes.length > 0) ||
                            (validationErrors.missingDistrictCodes && validationErrors.missingDistrictCodes.length > 0) ||
                            (validationErrors.schoolCodesWithoutDistrictCodes && validationErrors.schoolCodesWithoutDistrictCodes.length > 0) ||
                            (validationErrors.existingSchoolCodes && validationErrors.existingSchoolCodes.length > 0);

                        if (hasErrors) {
                            // Show error dialog
                            const dialogData: FileUploadErrorsData = {
                                type: 'schools',
                                errors: validationErrors
                            };

                            const dialogRef = this.dialog.open<any>(FileUploadErrorsDialogComponent, {
                                width: '700px',
                                maxWidth: '90vw',
                                data: dialogData,
                                disableClose: true
                            });

                            // Refresh table only after dialog is closed
                            dialogRef.closed.subscribe(() => {
                                this.loadSchools();
                            });
                        } else {
                            // No errors, show success message and refresh immediately
                            this.toastService.show(response.message || 'Fayl uğurla yükləndi', 'success');
                            this.loadSchools();
                        }
                    },
                    error: (error) => {
                        console.error(error);
                        this.toastService.show(error.error?.message || 'Fayl yüklənməsində xəta baş verdi', 'error');
                    }
                });
            }
        };

        document.body.appendChild(input);
        input.click();
        document.body.removeChild(input);
    }

    onPageChange(event: PaginationEvent): void {
        this.pageIndex = event.pageIndex;
        this.pageSize = event.pageSize;
        this.syncStateToUrl(); // KICIK_DUZELISLER_2026-09-11 п.3a
        this.loadSchools();
    }

    onSortChange(event: { column: string; direction: 'asc' | 'desc' }): void {
        this.sortColumn = event.column;
        this.sortDirection = event.direction;
        this.pageIndex = 0;
        this.syncStateToUrl(); // KICIK_DUZELISLER_2026-09-11 п.3a
        this.loadSchools();
    }

}
