import { ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { StatsService } from '../../services/stats.service';
import { ToastService } from '../../../../shared/components/ui/toast/toast.service';
import { Error } from '../../../../core/models/error.model';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, NavigationExtras, Params, Router, RouterModule } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ResponseHandlerUtil } from '../../../../core/utils/response-handler.util';
import { FilterPlaceBasis, extractFilterPlaceBasis } from '../../../../core/utils/filter-place-basis.util';
import { Stats } from '../../../../core/models/stats.model';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MonthNamePipe } from '../../../../shared/pipes/month-name.pipe';
import { District, DistrictResponse } from '../../../../core/models/district.model';
import { School, SchoolResponse } from '../../../../core/models/school.model';
import { Teacher, TeacherResponse } from '../../../../core/models/teacher.model';
import { Region, RegionResponse } from '../../../../core/models/region.model';
import { FilterParams } from '../../../../core/models/filterParams.model';
import { TeacherService } from '../../../teachers/services/teacher.service';
import { SchoolService } from '../../../schools/services/school.service';
import { DistrictService } from '../../../districts/services/district.service';
import { RegionService } from '../../../regions/services/region.service';
import { AuthService } from '../../../../core/services/auth.service';
import { Student } from '../../../../core/models/student.model';
import { StudentService } from '../../../students/services/student.service';
import { PaginationEvent } from '../../../../shared/components/ui/data-table/data-table.component';
import { TABLE_PAGE_SIZE_DEFAULT, TABLE_EXPORT_PAGE_SIZE } from '../../../../shared/components/ui/data-table/table-defaults';
import { FullscreenPanelComponent } from '../../../../shared/components/ui/fullscreen-panel/fullscreen-panel.component';
import { TabsComponent } from '../../../../shared/components/ui/tabs/tabs.component';
import { StatsFiltersComponent, DEFAULT_LEVEL_OPTIONS } from "../stats-filters/stats-filters.component";
import { StatsPagination } from '../../../../core/models/pagination.model';
import { ExamType } from '../../../../core/models/examType.model';
import { LevelScale } from '../../../../core/models/levelScale.model';
import { ExamTypeService } from '../../../exam-types/services/exam-type.service';
import { LevelScaleService } from '../../../exam-types/services/level-scale.service';
import * as XLSX from 'xlsx';
import { ExcelService } from '../../../../core/services/excel.service';
import { MomentDateFormatPipe } from '../../../../shared/pipes/moment-date-format.pipe';
import { DashboardService } from '../../../dashboard/services/dashboard.service';
import { UserSettings } from '../../../../core/models/settings.model';
import { BehaviorSubject, Subscription } from 'rxjs';
import { getCurrentAcademicYear, academicYearLabel } from '../../../../core/utils/academic-year.util';
import { DevelopingStudentsTabComponent } from '../developing-students-tab/developing-students-tab.component';
import { MonthStudentsTabComponent } from '../month-students-tab/month-students-tab.component';
import { RepublicMonthStudentsTabComponent } from '../republic-month-students-tab/republic-month-students-tab.component';
import { StudentsYearTabComponent } from '../students-year-tab/students-year-tab.component';
import { TeachersYearTabComponent } from "../teachers-year-tab/teachers-year-tab.component";
import { SchoolsYearTabComponent } from "../schools-year-tab/schools-year-tab.component";
import { DistrictsYearTabComponent } from "../districts-year-tab/districts-year-tab.component";
import { RegionsYearTabComponent } from "../regions-year-tab/regions-year-tab.component";
import { PermissionsService } from '../../../../core/services/permissions.service';
import { NavigationHistoryService } from '../../../../core/services/navigation-history.service';

// UI Components
import { LucideAngularModule, RefreshCw, Loader, AlertCircle, ArrowLeft } from 'lucide-angular';
import { ButtonComponent } from '../../../../shared/components/ui/button/button.component';

@Component({
    selector: 'app-stats',
    imports: [
        CommonModule,
        ReactiveFormsModule,
        RouterModule,
        LucideAngularModule,
        ButtonComponent,
        StatsFiltersComponent,
        DevelopingStudentsTabComponent,
        MonthStudentsTabComponent,
        RepublicMonthStudentsTabComponent,
        StudentsYearTabComponent,
        TeachersYearTabComponent,
        SchoolsYearTabComponent,
        DistrictsYearTabComponent,
        RegionsYearTabComponent,
        FullscreenPanelComponent,
        TabsComponent
    ],
    providers: [MonthNamePipe, MomentDateFormatPipe],
    templateUrl: './stats.component.html',
    styleUrl: './stats.component.scss'
})
export class StatsComponent implements OnInit, OnDestroy {
    // Icons
    readonly RefreshCw = RefreshCw;
    readonly Loader = Loader;
    readonly AlertCircle = AlertCircle;
    // YENI_DUZELISLER_2026-09-17 п.9a: иконка страничной "Geri" в шапке.
    readonly ArrowLeft = ArrowLeft;

    isloading: boolean = false;
    isUpdating: boolean = false;
    isUpdatingAll: boolean = false;
    stats: Stats = {
        studentsOfMonth: [],
        studentsOfMonthByRepublic: [],
        developingStudents: [],
        students: [],
        teachers: [],
        schools: [],
        districts: [],
        regions: [],
        studentsRating: []
    };
    totalCounts: StatsPagination = {
        studentsTotalCount: 0,
        allStudentsTotalCount: 0,
        allTeachersTotalCount: 0,
        allSchoolsTotalCount: 0,
        allDistrictsTotalCount: 0,
        allRegionsTotalCount: 0
    };
    selectedTab: 'developingStudents' | 'studentsOfMonth' | 'studentsOfMonthByRepublic' | 'allStudents' | 'allTeachers' | 'allSchools' | 'allDistricts' | 'allRegions' = 'developingStudents';
    developingStudentColumns: string[] = [];
    monthStudentColumns: string[] = [];
    studentColumns: string[] = [];
    teacherColumns: string[] = ['districtPlace', 'place', 'filterPlace', 'code', 'fullName', 'school', 'district', 'studentCount', 'score', 'averageScore'];
    schoolColumns: string[] = ['districtPlace', 'place', 'filterPlace', 'code', 'name', 'district', 'studentCount', 'score', 'averageScore'];
    districtColumns: string[] = ['place', 'filterPlace', 'code', 'name', 'studentCount', 'score', 'averageScore'];
    regionColumns: string[] = ['place', 'filterPlace', 'code', 'name', 'districtCount', 'studentCount', 'score', 'averageScore'];
    developingStudentsLabel$ = new BehaviorSubject<string>('Cari ayda inkişaf edən şagirdlər');
    studentsOfMonthLabel$ = new BehaviorSubject<string>('Cari ayın şagirdləri');
    studentsOfMonthByRepublicLabel$ = new BehaviorSubject<string>('Respublika üzrə cari ayın şagirdləri');

    private readonly availableDevelopingStudentColumns: string[] = [
        'level', 'code', 'fullname', 'grade', 'teacher', 'school', 'district', 'totalScore', 'averageScore',
    ];
    private readonly availableStudentColumns: string[] = [
        'place', 'districtPlace', 'filterPlace', 'code', 'fullname', 'grade', 'teacher', 'school', 'district', 'score', 'averageScore', 'participationCount',
    ];
    private readonly availableTeacherColumns: string[] = ['districtPlace', 'place', 'filterPlace', 'code', 'fullName', 'school', 'district', 'studentCount', 'score', 'averageScore'];
    private readonly availableSchoolColumns: string[] = ['districtPlace', 'place', 'filterPlace', 'code', 'name', 'district', 'studentCount', 'score', 'averageScore'];
    private readonly availableDistrictColumns: string[] = ['place', 'filterPlace', 'code', 'name', 'studentCount', 'score', 'averageScore'];
    private readonly availableRegionColumns: string[] = ['place', 'filterPlace', 'code', 'name', 'districtCount', 'studentCount', 'score', 'averageScore'];

    selectedMonth: string = new Date().getFullYear() + '-0'; // Формат: 'MM-YYYY-DD', где MM - месяц, YYYY - год, DD - день
    selectedAcademicYear: number = getCurrentAcademicYear();
    readonly academicYearLabel = academicYearLabel;
    /** Месяц фильтра на годовых вкладках (İlin ...) — 0 значит «Bütün il» (п.10 ТЗ 04.09.2026).
     *  В отличие от selectedMonth (пара Ay+İl на месячных вкладках), тут нет отдельного
     *  календарного года: он вычисляется из этого месяца и selectedAcademicYear, см.
     *  selectedYearlyCalendarYear — то же правило, по которому определён
     *  student_results.academic_year (сентябрь-декабрь → тот же учебный год, январь-июнь → следующий). */
    selectedYearlyMonth: number = 0;

    private readonly yearlyTabNoun: Record<string, string> = {
        allStudents: 'şagirdlər',
        // YENI_DUZELISLER_2026-09-17 п.3: "Müəllim" → "Layihə müəllimi".
        allTeachers: 'müəllimlər',
        allSchools: 'məktəblər',
        allDistricts: 'təhsil sektorları',
        allRegions: 'regional təhsil idarələri'
    };

    /** Календарный год, которому принадлежит selectedYearlyMonth в контексте selectedAcademicYear. */
    get selectedYearlyCalendarYear(): number {
        return this.selectedYearlyMonth >= 9 ? this.selectedAcademicYear : this.selectedAcademicYear + 1;
    }

    /** month=YYYY-MM для бэкенда — только когда месяц реально выбран (не «Bütün il»),
     *  иначе undefined, чтобы поле вообще не попадало в запрос. */
    get selectedYearlyMonthParam(): string | undefined {
        if (!this.selectedYearlyMonth) return undefined;
        return `${this.selectedYearlyCalendarYear}-${String(this.selectedYearlyMonth).padStart(2, '0')}`;
    }

    /** Подпись над таблицей годовых вкладок. Геттер, а не BehaviorSubject (как у месячных
     *  developingStudentsLabel$ и соседних) — так подпись не может рассинхронизироваться,
     *  если где-то забыть вызвать обновление после смены selectedAcademicYear/selectedYearlyMonth. */
    get yearlyTabLabel(): string {
        if (!this.selectedYearlyMonth) {
            return `${academicYearLabel(this.selectedAcademicYear)} tədris ili`;
        }
        const monthLabel = this.monthNamePipe.transform(this.selectedYearlyMonthParam!);
        const noun = this.yearlyTabNoun[this.selectedTab] ?? '';
        return `${monthLabel} ${this.selectedYearlyCalendarYear} — ən çox xal toplayan ${noun}`;
    }

    // Отображаемые наборы колонок годовых вкладок — averageScore скрывается, когда выбран
    // месяц (бэкенд шлёт null, среднего балла за месяц не существует). Сами сохранённые
    // настройки (studentColumns и т.д.) не трогаем — фильтруем только то, что показываем.
    get displayedStudentColumns(): string[] {
        return this.selectedYearlyMonth ? this.studentColumns.filter(c => c !== 'averageScore') : this.studentColumns;
    }
    get displayedTeacherColumns(): string[] {
        return this.selectedYearlyMonth ? this.teacherColumns.filter(c => c !== 'averageScore') : this.teacherColumns;
    }
    get displayedSchoolColumns(): string[] {
        return this.selectedYearlyMonth ? this.schoolColumns.filter(c => c !== 'averageScore') : this.schoolColumns;
    }
    get displayedDistrictColumns(): string[] {
        return this.selectedYearlyMonth ? this.districtColumns.filter(c => c !== 'averageScore') : this.districtColumns;
    }
    get displayedRegionColumns(): string[] {
        return this.selectedYearlyMonth ? this.regionColumns.filter(c => c !== 'averageScore') : this.regionColumns;
    }
    selectedRegionIds: string[] = [];
    selectedDistrictIds: string[] = [];
    selectedSchoolIds: string[] = [];
    selectedTeacherIds: string[] = [];
    selectedGrades: number[] = [];
    selectedLevels: string[] = [];
    selectedTabIndex: number = 0;

    // IMTAHAN_NOVLERI_TASK.md §6 — /type-ratings — тот же StatsComponent, но с обязательным
    // селектом типа экзамена (data.examTypeSelectable в app.routes.ts). /stats остаётся
    // false во всём и не меняет поведение (не подмешивает examTypeId ни в один запрос).
    examTypeSelectable = false;
    examTypes: ExamType[] = [];
    selectedExamTypeId: number | null = null;
    levelScales: LevelScale[] = [];
    levelOptions: { label: string; value: string }[] = DEFAULT_LEVEL_OPTIONS;

    // Все возможные табы
    private allTabs = [
        { label: 'İnkişaf edən şagirdlər', key: 'developingStudents', permission: 'showStudentsTab' },
        { label: 'Ayın şagirdləri', key: 'studentsOfMonth', permission: 'showStudentsTab' },
        { label: 'Respublika üzrə ayın şagirdləri', key: 'studentsOfMonthByRepublic', permission: 'showStudentsTab' },
        { label: 'İlin şagirdləri', key: 'allStudents', permission: 'showStudentsTab' },
        { label: 'İlin müəllimləri', key: 'allTeachers', permission: 'showTeachersTab' },
        { label: 'İlin məktəbləri', key: 'allSchools', permission: 'showSchoolsTab' },
        { label: 'İlin təhsil sektorları', key: 'allDistricts', permission: 'showDistrictsTab' },
        { label: 'İlin regional idarələri', key: 'allRegions', permission: 'showRegionsTab' }
    ];

    // Геттер для фильтрации табов по правам доступа
    get tabs() {
        return this.allTabs.filter(tab =>
            this.permissions.canShowUI(tab.permission as any)
        );
    }
    regions: Region[] = [];
    districts: District[] = [];
    schools: School[] = [];
    teachers: Teacher[] = [];
    students: Student[] = [];
    totalCount: number = 0;
    /** Metric the "Filtr üzrə yer" column of the current table was ranked by (from the list response). */
    filterPlaceBasis: FilterPlaceBasis | null = null;
    pageSize: number = TABLE_PAGE_SIZE_DEFAULT;
    studentsPageSize: number = TABLE_PAGE_SIZE_DEFAULT;
    pageIndex: number = 0;
    isTablesFullscreen = false;
    isExportingExcel = false;
    errorMessage: string = '';
    gradesOptions: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    darkMode: boolean = false;
    searchString: string = '';
    /** The request behind the visible table: a slower earlier search must not overwrite a newer one. */
    private tableLoad?: Subscription;
    sortDirection: 'asc' | 'desc' | '' = 'desc';
    sortActive: string = 'score';

    // Navigation history for back button functionality
    private navigationHistory: Array<{
        tabIndex: number;
        regionIds: string[];
        districtIds: string[];
        schoolIds: string[];
        teacherIds: string[];
        search: string;
    }> = [];

    isAdminOrSuperAdmin$ = this.authService.isAdminOrSuperAdmin$;
    authorizedUserRole: string | null = null;

    // Данные текущего пользователя
    currentUser: any = null;

    constructor(
        private authService: AuthService,
        private statsService: StatsService,
        private districtService: DistrictService,
        private regionService: RegionService,
        private schoolService: SchoolService,
        private teacherService: TeacherService,
        private studentService: StudentService,
        private excelService: ExcelService,
        private router: Router,
        private route: ActivatedRoute,
        private toastService: ToastService,
        private monthNamePipe: MonthNamePipe,
        private dashboardService: DashboardService,
        private examTypeService: ExamTypeService,
        private levelScaleService: LevelScaleService,
        public permissions: PermissionsService,
        // YENI_DUZELISLER_2026-09-17 п.9a/9b: назван НЕ navigationHistory — это имя уже занято
        // приватным массивом drill-down истории (см. ниже, строка ~232), другая сущность.
        private navigationHistoryService: NavigationHistoryService,
        private location: Location
    ) { }

    private destroyRef = inject(DestroyRef);

    // Helper function to check if current tab is a student month tab
    private readonly monthTabKeys = ['developingStudents', 'studentsOfMonth', 'studentsOfMonthByRepublic'];
    isStudentMonthTab(): boolean {
        return this.monthTabKeys.includes(this.selectedTab);
    }

    private get currentMonth(): string {
        return `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    }

    private get defaultExamTypeId(): number | null {
        return this.examTypes.find(t => !t.isBase)?.id ?? this.examTypes[0]?.id ?? null;
    }

    /** Visible filters of the current tab that differ from the default. Role-forced ones are hidden
     *  and do not count. */
    get activeFilterCount(): number {
        const tab = this.selectedTab;
        const month = this.isStudentMonthTab();
        const students = month || tab === 'allStudents';
        return [
            this.examTypeSelectable && this.selectedExamTypeId !== this.defaultExamTypeId,
            month && this.selectedMonth !== this.currentMonth,
            !month && this.selectedAcademicYear !== getCurrentAcademicYear(),
            !month && !!this.selectedYearlyMonth,
            tab !== 'allRegions' && !this.shouldHideRegionFilter && this.selectedRegionIds.length > 0,
            tab !== 'allRegions' && tab !== 'allDistricts' && !this.shouldHideDistrictFilter && this.selectedDistrictIds.length > 0,
            (students || tab === 'allTeachers') && !this.shouldHideSchoolFilter && this.selectedSchoolIds.length > 0,
            students && !this.shouldHideTeacherFilter && this.selectedTeacherIds.length > 0,
            students && !this.shouldHideGradeFilter && this.selectedGrades.length > 0,
            month && !this.shouldHideLevelFilter && this.selectedLevels.length > 0,
        ].filter(Boolean).length;
    }

    /** «Təmizlə»: back to the default state; selections forced by the role stay. */
    clearFilters(): void {
        if (!this.shouldHideRegionFilter) this.selectedRegionIds = [];
        if (!this.shouldHideDistrictFilter) this.selectedDistrictIds = [];
        if (!this.shouldHideSchoolFilter) this.selectedSchoolIds = [];
        if (!this.shouldHideTeacherFilter) this.selectedTeacherIds = [];
        this.selectedGrades = [];
        this.selectedLevels = [];
        if (this.examTypeSelectable) {
            this.selectedExamTypeId = this.defaultExamTypeId;
            this.rebuildLevelOptions();
        }
        this.selectedAcademicYear = getCurrentAcademicYear();
        this.selectedYearlyMonth = 0;
        this.selectedMonth = this.currentMonth;
        this.updateMonthLabels();
        this.searchString = '';
        this.pageIndex = 0;
        this.loadDistricts();
        this.loadSchools();
        this.loadTeachers();
        this.reloadCurrentTab();
        this.syncFiltersToUrl();
    }

    private updateMonthLabels(): void {
        const month = this.monthNamePipe.transform(this.selectedMonth);
        this.developingStudentsLabel$.next(`${month} ayında inkişaf edən şagirdlər`);
        this.studentsOfMonthLabel$.next(`${month} ayında ayın şagirdləri`);
        this.studentsOfMonthByRepublicLabel$.next(`${month} ayında respublika üzrə ayın şagirdləri`);
    }

    ngOnInit(): void {
        // IMTAHAN_NOVLERI_TASK.md §6 — /type-ratings передаёт это через route data (app.routes.ts).
        this.examTypeSelectable = this.route.snapshot.data['examTypeSelectable'] === true;

        this.authService.isLoggedIn$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(isLoggedIn => {
            if (isLoggedIn) {
                this.authorizedUserRole = this.authService.getRole();
                this.loadCurrentUserData();
                this.loadSettings();
                this.loadRegions();
                // Не загружаем районы/школы/учителей сразу — районы зависят от возможного
                // restored regionIds из query-параметров, см. подписку ниже

                if (this.examTypeSelectable) {
                    // Тип экзамена нужен ДО первой загрузки данных (examTypeParams() читает
                    // selectedExamTypeId) — иначе первый запрос уйдёт без него.
                    forkJoin([this.examTypeService.getExamTypes(), this.levelScaleService.getLevelScales()])
                        .pipe(takeUntilDestroyed(this.destroyRef))
                        .subscribe({
                            next: ([types, scales]) => {
                                this.examTypes = types.filter(t => t.active);
                                this.levelScales = scales;
                                this.subscribeToQueryParams();
                            },
                            error: (error: any) => {
                                this.toastService.show(error?.error?.message ?? 'İmtahan növləri yüklənərkən xəta baş verdi', 'error');
                            }
                        });
                } else {
                    this.subscribeToQueryParams();
                }
            }
            else {
                this.router.navigate(['/login']);
            }
        });
    }

    private subscribeToQueryParams(): void {
        this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params: Params) => {
            // Restore filters
            this.selectedRegionIds = params['regionIds'] ? params['regionIds'].split(',').filter((id: string) => id.trim() !== '') : [];
            this.selectedDistrictIds = params['districtIds'] ? params['districtIds'].split(',').filter((id: string) => id.trim() !== '') : [];
            this.selectedSchoolIds = params['schoolIds'] ? params['schoolIds'].split(',').filter((id: string) => id.trim() !== '') : [];
            this.selectedTeacherIds = params['teacherIds'] ? params['teacherIds'].split(',').filter((id: string) => id.trim() !== '') : [];
            this.selectedGrades = params['grades'] ? params['grades'].split(',').map(Number).filter((g: number) => !isNaN(g)) : [];
            this.selectedLevels = params['levels'] ? params['levels'].split(',').filter((l: string) => l.trim() !== '') : [];
            this.searchString = params['search'] || '';
            // Учебный год восстанавливается вместе с остальным фильтром (см. openStudentDetails).
            const restoredYear = params['academicYear'] ? +params['academicYear'] : NaN;
            this.selectedAcademicYear = isNaN(restoredYear) ? getCurrentAcademicYear() : restoredYear;

            // IMTAHAN_NOVLERI_TASK.md §6 — тип экзамена восстанавливается из URL, если он там
            // есть и существует среди активных типов; иначе дефолт заказчика — «второй по
            // списку, не базовый» (первый активный НЕ базовый тип в порядке сортировки), а
            // если таких нет — первый вообще. Только на /type-ratings — на /stats examTypes
            // всегда пуст, этот блок не выполняется.
            if (this.examTypeSelectable) {
                const restoredExamTypeId = params['examTypeId'] ? +params['examTypeId'] : NaN;
                this.selectedExamTypeId = (!isNaN(restoredExamTypeId) && this.examTypes.some(t => t.id === restoredExamTypeId))
                    ? restoredExamTypeId
                    : this.defaultExamTypeId;
                this.rebuildLevelOptions();
            }

            // Список районов зависит от возможного restored regionIds
            this.loadDistricts();

            // Restore month and tab
            this.selectedMonth = params['month'] || this.currentMonth;
            this.selectedTab = params['tab'] || 'developingStudents';

            // Restore sort and pagination
            this.sortActive = params['sortActive'] || 'averageScore';
            this.sortDirection = params['sortDirection'] || 'desc';
            this.pageSize = params['pageSize'] ? +params['pageSize'] : TABLE_PAGE_SIZE_DEFAULT;
            this.studentsPageSize = params['studentsPageSize'] ? +params['studentsPageSize'] : TABLE_PAGE_SIZE_DEFAULT;
            this.pageIndex = params['pageIndex'] ? +params['pageIndex'] : 0;

            // Map tab to correct tab index and load data
            if (this.selectedTab === 'developingStudents') {
                this.selectedTabIndex = 0;
                this.loadSchools();
                this.loadTeachers();
                this.loadDevelopingStudentsStats();
            } else if (this.selectedTab === 'studentsOfMonth') {
                this.selectedTabIndex = 1;
                this.loadSchools();
                this.loadTeachers();
                this.loadStudentsOfMonthStats();
            } else if (this.selectedTab === 'studentsOfMonthByRepublic') {
                this.selectedTabIndex = 2;
                this.loadSchools();
                this.loadTeachers();
                this.loadStudentsOfMonthByRepublicStats();
            } else if (this.selectedTab === 'allStudents') {
                this.selectedTabIndex = 3;
                this.loadSchools();
                this.loadTeachers();
                this.loadAllStudentsStats();
            } else if (this.selectedTab === 'allTeachers') {
                this.selectedTabIndex = 4;
                this.loadSchools();
                this.loadTeachersStats();
            } else if (this.selectedTab === 'allSchools') {
                this.selectedTabIndex = 5;
                this.loadSchoolsStats();
            } else if (this.selectedTab === 'allDistricts') {
                this.selectedTabIndex = 6;
                this.loadDistrictsStats();
            } else if (this.selectedTab === 'allRegions') {
                this.selectedTabIndex = 7;
                this.loadRegionsStats();
            }

            const monthPart = this.selectedMonth.split('-')[1];
            if (monthPart !== '0') {
                this.updateMonthLabels();
            }
        });
    }

    // CHANGE: Метод для загрузки настроек из localStorage
    private loadSettings() {
        const role = this.authService.getCurrentUserValue()?.role;
        const isAdmin = role === 'admin' || role === 'superadmin' || role === 'moderator';

        if (isAdmin) {
            // Admin loads their own personal settings
            this.dashboardService.getRatingColumns(this.authService.getUserId() || '')
                .subscribe({
                    next: (settings: UserSettings) => {
                        this.developingStudentColumns = settings.developingStudentCollumns || this.availableDevelopingStudentColumns;
                        this.monthStudentColumns = settings.studentCollumns || this.availableStudentColumns;
                        this.studentColumns = settings.allStudentCollumns || this.availableStudentColumns;
                        this.teacherColumns = settings.allTeacherCollumns || this.availableTeacherColumns;
                        this.schoolColumns = settings.allSchoolCollumns || this.availableSchoolColumns;
                        this.districtColumns = settings.allDistrictCollumns || this.availableDistrictColumns;
                        this.regionColumns = settings.allRegionCollumns || this.availableRegionColumns;
                    },
                    error: (error: Error) => {
                        console.error('Error loading settings:', error);
                    }
                });
        } else {
            // Non-admin roles load global role-specific columns from roleSettings
            this.dashboardService.getGlobalColumns().subscribe({
                next: (settings: UserSettings) => {
                    const roleKey = role as string;
                    const roleData = (settings?.roleSettings as any)?.[roleKey];
                    if (!roleData) return;

                    const pick = (tabKey: string, fallback: string[]) => {
                        const cols: string[] = roleData[tabKey];
                        return cols && cols.length > 0 ? cols : fallback;
                    };

                    this.developingStudentColumns = pick('developingStudents', this.availableDevelopingStudentColumns);
                    this.monthStudentColumns      = pick('monthStudents', this.availableStudentColumns);
                    this.studentColumns           = pick('allStudents', this.availableStudentColumns);
                    this.teacherColumns           = pick('allTeachers', this.availableTeacherColumns);
                    this.schoolColumns            = pick('allSchools', this.availableSchoolColumns);
                    this.districtColumns          = pick('allDistricts', this.availableDistrictColumns);
                    this.regionColumns            = pick('allRegions', this.availableRegionColumns);
                },
                error: (error: Error) => {
                    console.error('Error loading global settings:', error);
                }
            });
        }
    }

    // Загрузка данных текущего пользователя для отображения заголовков
    private loadCurrentUserData(): void {
        // Сначала проверяем, есть ли уже данные в AuthService
        const cachedUser = this.authService.getCurrentUserValue();

        if (cachedUser) {
            // Используем кешированные данные, не делаем запрос
            this.currentUser = cachedUser;
            this.setupUserContext();
        } else {
            // Только если данных нет - делаем запрос
            this.authService.getCurrentUser().subscribe({
                next: (response) => {
                    if (response.success && response.data) {
                        this.currentUser = response.data;
                        this.setupUserContext();
                    }
                },
                error: (error) => {
                    console.error('Error loading current user:', error);
                }
            });
        }
    }

    // Настройка контекста пользователя (заголовки, фильтры)
    // YENI_DUZELISLER_2026-09-17 п.1c: более узкие фильтры, пришедшие из ссылки профиля (п.1),
    // намеренно не сбрасываются — здесь выставляются только ключи своего уровня.
    private setupUserContext(): void {
        if (!this.currentUser) return;

        const role = this.currentUser.role;

        if (role === 'schoolDirector' && this.currentUser.schoolId) {
            // Для директора школы - загружаем данные школы
            this.schoolService.getSchoolById(this.currentUser.schoolId).subscribe({
                next: (school) => {
                    // Автоматически устанавливаем фильтры для директора
                    this.selectedSchoolIds = [this.currentUser.schoolId];
                    if (school.district?.id) {
                        this.selectedDistrictIds = [school.district.id];
                    }
                    // Reload current tab now that filters are set
                    this.reloadCurrentTab();
                    // YENI_DUZELISLER_2026-09-17 п.9b: ролевой фильтр тоже должен оказаться в URL.
                    this.syncFiltersToUrl();
                },
                error: (error) => console.error('Error loading school data:', error)
            });
        } else if (role === 'regionRepresenter' && this.currentUser.regionId) {
            // Для представителя региона - загружаем данные региона
            this.regionService.getRegionById(this.currentUser.regionId).subscribe({
                next: (region) => {
                    // Автоматически устанавливаем фильтр для представителя региона
                    this.selectedRegionIds = [this.currentUser.regionId];
                    this.loadDistricts();
                    // Reload current tab now that filters are set
                    this.reloadCurrentTab();
                    // YENI_DUZELISLER_2026-09-17 п.9b: ролевой фильтр тоже должен оказаться в URL.
                    this.syncFiltersToUrl();
                },
                error: (error) => console.error('Error loading region data:', error)
            });
        } else if (role === 'districtRepresenter' && this.currentUser.districtId) {
            // Для представителя района - загружаем данные района
            this.districtService.getDistrictById(this.currentUser.districtId).subscribe({
                next: (district) => {
                    // Автоматически устанавливаем фильтр для представителя района
                    this.selectedDistrictIds = [this.currentUser.districtId];
                    // Reload current tab now that filters are set
                    this.reloadCurrentTab();
                    // YENI_DUZELISLER_2026-09-17 п.9b: ролевой фильтр тоже должен оказаться в URL.
                    this.syncFiltersToUrl();
                },
                error: (error) => console.error('Error loading district data:', error)
            });
        } else if (role === 'teacher' && this.currentUser.teacherId) {
            // Для учителя - загружаем данные учителя
            this.teacherService.getTeacherById(this.currentUser.teacherId).subscribe({
                next: (teacher) => {
                    // Автоматически устанавливаем фильтры для учителя
                    this.selectedTeacherIds = [this.currentUser.teacherId];
                    if (teacher.school?.id) {
                        this.selectedSchoolIds = [teacher.school.id];
                    }
                    if (teacher.district?.id) {
                        this.selectedDistrictIds = [teacher.district.id];
                    }
                    // Reload current tab now that filters are set
                    this.reloadCurrentTab();
                    // YENI_DUZELISLER_2026-09-17 п.9b: ролевой фильтр тоже должен оказаться в URL.
                    this.syncFiltersToUrl();
                },
                error: (error) => console.error('Error loading teacher data:', error)
            });
        }
    }

    // Перезагружает данные текущей вкладки после установки ролевых фильтров
    private reloadCurrentTab(): void {
        switch (this.selectedTab) {
            case 'allTeachers':               this.loadTeachersStats(); break;
            case 'allSchools':                this.loadSchoolsStats(); break;
            case 'allDistricts':              this.loadDistrictsStats(); break;
            case 'allRegions':                this.loadRegionsStats(); break;
            case 'allStudents':               this.loadAllStudentsStats(); break;
            case 'developingStudents':        this.loadDevelopingStudentsStats(); break;
            case 'studentsOfMonth':           this.loadStudentsOfMonthStats(); break;
            case 'studentsOfMonthByRepublic': this.loadStudentsOfMonthByRepublicStats(); break;
        }
    }

    // pageTitle со всей ролевой логикой удалён (П.7): заголовок теперь единый статический
    // в шаблоне. Поля current*Name больше нигде не читались — тоже убраны.

    // Фильтр бесполезен для роли, если его значение и так жёстко зафиксировано контекстом
    // роли (например, у представителя района всегда выбран его единственный район) —
    // такие фильтры не отключаем, а полностью скрываем из формы.
    get shouldHideRegionFilter(): boolean {
        const role = this.authorizedUserRole;
        return role === 'schoolDirector' || role === 'teacher' || role === 'districtRepresenter' || role === 'regionRepresenter' || role === 'student';
    }

    get shouldHideDistrictFilter(): boolean {
        const role = this.authorizedUserRole;
        return role === 'schoolDirector' || role === 'teacher' || role === 'districtRepresenter' || role === 'student';
    }

    get shouldHideSchoolFilter(): boolean {
        const role = this.authorizedUserRole;
        return role === 'schoolDirector' || role === 'teacher' || role === 'student';
    }

    get shouldHideTeacherFilter(): boolean {
        const role = this.authorizedUserRole;
        return role === 'teacher' || role === 'student';
    }

    // Ученик видит только себя — фильтрация по оценкам/уровню тоже не имеет смысла
    get shouldHideGradeFilter(): boolean {
        return this.authorizedUserRole === 'student';
    }

    get shouldHideLevelFilter(): boolean {
        return this.authorizedUserRole === 'student';
    }

    // Поиск по коду бесполезен там, где для роли на текущей вкладке физически всегда
    // ровно одна строка (её собственная) — например, у учителя на вкладке "İlin
    // müəllimləri" или у директора школы на "İlin məktəbləri". На вкладках с несколькими
    // подчинёнными строками (свои ученики/школы/районы) поиск остаётся полезным.
    get shouldHideSearchFilter(): boolean {
        const role = this.authorizedUserRole;
        if (role === 'student') return true;
        if (role === 'teacher' && this.selectedTab === 'allTeachers') return true;
        if (role === 'schoolDirector' && this.selectedTab === 'allSchools') return true;
        if (role === 'districtRepresenter' && this.selectedTab === 'allDistricts') return true;
        if (role === 'regionRepresenter' && this.selectedTab === 'allRegions') return true;
        return false;
    }

    // Метод для загрузки развивающихся студентов
    loadDevelopingStudentsStats(): void {
        // Проверяем, что месяц выбран (не равен "YYYY-0")
        const monthPart = this.selectedMonth.split('-')[1];
        if (monthPart === '0') {
            this.toastService.show('Ay seçilməyib', 'error');
            return;
        }

        this.isloading = true;
        this.stats.developingStudents = [];

        const params: FilterParams = {
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
            levels: this.selectedLevels.join(","),
            sortColumn: this.sortActive || 'averageScore',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            month: this.selectedMonth,
            ...this.examTypeParams(),
        };

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.statsService.getDevelopingStudentsStats(params).subscribe({
            next: (response) => {
                this.isloading = false;
                this.stats.developingStudents = ResponseHandlerUtil.extractData<any[]>(response) || [];
            },
            error: (error: any) => {
                this.isloading = false;
                if (error.status !== 404) {
                    this.toastService.show(error.error?.message || 'Xəta baş verdi', 'error');
                }
            }
        });
    }

    // Метод для загрузки студентов месяца по районам
    loadStudentsOfMonthStats(): void {
        // Проверяем, что месяц выбран (не равен "YYYY-0")
        const monthPart = this.selectedMonth.split('-')[1];
        if (monthPart === '0') {
            this.toastService.show('Ay seçilməyib', 'error');
            return;
        }

        this.isloading = true;
        this.stats.studentsOfMonth = [];

        const params: FilterParams = {
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
            levels: this.selectedLevels.join(","),
            sortColumn: this.sortActive || 'averageScore',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            month: this.selectedMonth,
            ...this.examTypeParams(),
        };

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.statsService.getStudentsOfMonthStats(params).subscribe({
            next: (response) => {
                this.isloading = false;
                this.stats.studentsOfMonth = ResponseHandlerUtil.extractData<any[]>(response) || [];
            },
            error: (error: any) => {
                this.isloading = false;
                if (error.status !== 404) {
                    this.toastService.show(error.error?.message || 'Xəta baş verdi', 'error');
                }
            }
        });
    }

    // Метод для загрузки студентов месяца по республике
    loadStudentsOfMonthByRepublicStats(): void {
        // Проверяем, что месяц выбран (не равен "YYYY-0")
        const monthPart = this.selectedMonth.split('-')[1];
        if (monthPart === '0') {
            this.toastService.show('Ay seçilməyib', 'error');
            return;
        }

        this.isloading = true;
        this.stats.studentsOfMonthByRepublic = [];

        const params: FilterParams = {
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
            levels: this.selectedLevels.join(","),
            sortColumn: this.sortActive || 'score',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            month: this.selectedMonth,
            ...this.examTypeParams(),
        };

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.statsService.getStudentsOfMonthByRepublicStats(params).subscribe({
            next: (response) => {
                this.isloading = false;
                this.stats.studentsOfMonthByRepublic = ResponseHandlerUtil.extractData<any[]>(response) || [];
            },
            error: (error: any) => {
                this.isloading = false;
                if (error.status !== 404) {
                    this.toastService.show(error.error?.message || 'Xəta baş verdi', 'error');
                }
            }
        });
    }

    // Общий метод для совместимости (можно удалить позже)
    loadMonthStudentsStats(): void {
        // Вызываем соответствующий метод в зависимости от активного таба
        if (this.selectedTabIndex === 0) {
            this.loadDevelopingStudentsStats();
        } else if (this.selectedTabIndex === 1) {
            this.loadStudentsOfMonthStats();
        } else if (this.selectedTabIndex === 2) {
            this.loadStudentsOfMonthByRepublicStats();
        }
    }

    loadAllStudentsStats(): void {
        const params: FilterParams = {
            page: this.pageIndex + 1,
            size: this.studentsPageSize,
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
            sortColumn: this.sortActive || 'score',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            academicYear: this.selectedAcademicYear,
            ...this.examTypeParams(),
            ratedOnly: true,
        };
        if (this.selectedYearlyMonth) {
            params.month = this.selectedYearlyMonthParam;
        }

        this.isloading = true;
        this.stats.students = [];

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.studentService.getStudents(params).subscribe({
            next: (response) => {
                this.isloading = false;
                const paginatedData = ResponseHandlerUtil.extractPaginatedData<Student>(response);
                this.filterPlaceBasis = extractFilterPlaceBasis(response);
                this.stats.students = paginatedData.data || [];
                this.totalCounts.allStudentsTotalCount = paginatedData.totalCount || 0;
            },
            error: (error: Error) => {
                this.isloading = false;
                this.toastService.show(error.error.message, 'error');
            }
        });
    }

    loadTeachersStats(): void {
        const params: FilterParams = {
            page: this.pageIndex + 1,
            size: this.pageSize,
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
            sortColumn: this.sortActive || 'score',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            academicYear: this.selectedAcademicYear,
            ...this.examTypeParams(),
            ratedOnly: true,
        }
        if (this.selectedYearlyMonth) {
            params.month = this.selectedYearlyMonthParam;
        }

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.statsService.getTeachersStats(params).subscribe({
            next: (response: any) => {
                this.isloading = false;
                const statsData = ResponseHandlerUtil.extractPaginatedData<Teacher>(response);
                this.filterPlaceBasis = extractFilterPlaceBasis(response);
                this.stats = {
                    ...this.stats, teachers: statsData.data || []
                };
                this.totalCounts.allTeachersTotalCount = statsData.totalCount || 0;
            },
            error: (error: Error) => {
                this.isloading = false;
                this.toastService.show(error.error.message, 'error');
            }
        });
    }

    loadSchoolsStats(): void {
        const params: FilterParams = {
            page: this.pageIndex + 1,
            size: this.pageSize,
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
            sortColumn: this.sortActive || 'score',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            academicYear: this.selectedAcademicYear,
            ...this.examTypeParams(),
            ratedOnly: true,
        }
        if (this.selectedYearlyMonth) {
            params.month = this.selectedYearlyMonthParam;
        }

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.statsService.getSchoolsStats(params).subscribe({
            next: (response) => {
                this.isloading = false;
                const statsData = ResponseHandlerUtil.extractPaginatedData<School>(response);
                this.filterPlaceBasis = extractFilterPlaceBasis(response);
                this.stats = { ...this.stats, schools: statsData.data || [] };
                this.totalCounts.allSchoolsTotalCount = statsData.totalCount || 0;
            },
            error: (error: Error) => {
                this.isloading = false;
                this.toastService.show(error.error.message, 'error');
            }
        });
    }

    loadDistrictsStats(): void {
        const params: FilterParams = {
            page: this.pageIndex + 1,
            size: this.pageSize,
            regionIds: this.selectedRegionIds.join(","),
            sortColumn: this.sortActive || 'score',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            academicYear: this.selectedAcademicYear,
            ...this.examTypeParams(),
            ratedOnly: true,
        }
        if (this.selectedYearlyMonth) {
            params.month = this.selectedYearlyMonthParam;
        }

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.statsService.getDistrictsStats(params).subscribe({
            next: (response: any) => {
                this.isloading = false;
                const statsData = ResponseHandlerUtil.extractPaginatedData<District>(response);
                this.filterPlaceBasis = extractFilterPlaceBasis(response);
                this.stats = { ...this.stats, districts: statsData.data || [] };
                this.totalCounts.allDistrictsTotalCount = statsData.totalCount || 0;
            },
            error: (error: Error) => {
                this.isloading = false;
                this.toastService.show(error.error.message, 'error');
            }
        });
    }

    loadRegionsStats(): void {
        const params: FilterParams = {
            page: this.pageIndex + 1,
            size: this.pageSize,
            sortColumn: this.sortActive || 'score',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            academicYear: this.selectedAcademicYear,
            ...this.examTypeParams(),
            ratedOnly: true,
        }
        if (this.selectedYearlyMonth) {
            params.month = this.selectedYearlyMonthParam;
        }

        this.tableLoad?.unsubscribe();
        this.tableLoad = this.statsService.getRegionsStats(params).subscribe({
            next: (response: any) => {
                this.isloading = false;
                const statsData = ResponseHandlerUtil.extractPaginatedData<Region>(response);
                this.filterPlaceBasis = extractFilterPlaceBasis(response);
                this.stats = { ...this.stats, regions: statsData.data || [] };
                this.totalCounts.allRegionsTotalCount = statsData.totalCount || 0;
            },
            error: (error: Error) => {
                this.isloading = false;
                this.toastService.show(error.error.message, 'error');
            }
        });
    }


    onAcademicYearChanged(year: number): void {
        this.selectedAcademicYear = year;
        this.pageIndex = 0;
        if (this.selectedTab === 'allStudents') {
            this.loadAllStudentsStats();
        } else if (this.selectedTab === 'allTeachers') {
            this.loadTeachersStats();
        } else if (this.selectedTab === 'allSchools') {
            this.loadSchoolsStats();
        } else if (this.selectedTab === 'allDistricts') {
            this.loadDistrictsStats();
        } else if (this.selectedTab === 'allRegions') {
            this.loadRegionsStats();
        }
        this.syncFiltersToUrl();
    }

    // Фильтр «Ay» на годовых вкладках (İlin ...) — п.10 ТЗ 04.09.2026.
    onYearlyMonthChanged(month: number): void {
        this.selectedYearlyMonth = month;
        this.pageIndex = 0;
        // averageScore в месячном срезе не существует (бэкенд шлёт null) — сортировка по
        // ней осталась бы висеть на скрытой колонке.
        if (month && this.sortActive === 'averageScore') {
            this.sortActive = 'score';
        }
        if (this.selectedTab === 'allStudents') {
            this.loadAllStudentsStats();
        } else if (this.selectedTab === 'allTeachers') {
            this.loadTeachersStats();
        } else if (this.selectedTab === 'allSchools') {
            this.loadSchoolsStats();
        } else if (this.selectedTab === 'allDistricts') {
            this.loadDistrictsStats();
        } else if (this.selectedTab === 'allRegions') {
            this.loadRegionsStats();
        }
        this.syncFiltersToUrl();
    }

    // Filters

    loadTeachers(): void {
        const params: FilterParams = {
            page: this.pageIndex + 1,
            size: this.pageSize,
            regionIds: this.selectedRegionIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            sortColumn: 'fullname',
            sortDirection: 'asc'
        }

        this.teacherService.getTeachersForFilter(params)
            .subscribe({
                next: (data: Teacher[]) => {
                    this.teachers = Array.isArray(data) ? data : [];
                },
                error: (error: Error) => {
                    this.teachers = [];
                    this.toastService.show(error.error.message, 'error');
                }
            });

    }

    loadSchools(): void {
        const params: FilterParams = {
            page: this.pageIndex + 1,
            size: this.pageSize,
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            sortColumn: 'name',
            sortDirection: 'asc',
        }

        this.schoolService.getSchoolsForFilter(params)
            .subscribe({
                next: (data: School[]) => {
                    this.schools = Array.isArray(data) ? data : [];
                },
                error: (error: Error) => {
                    this.schools = [];
                    this.toastService.show(error.error.message, 'error');
                }
            });

    }

    loadDistricts(): void {
        const params: FilterParams = {
            regionIds: this.selectedRegionIds.join(","),
            sortColumn: 'name',
            sortDirection: 'asc'
        }

        this.districtService.getDistricts(params)
            .subscribe({
                next: (response: DistrictResponse) => {
                    const data = ResponseHandlerUtil.extractData<District[]>(response);
                    this.districts = Array.isArray(data) ? data : [];
                },
                error: (error: Error) => {
                    this.districts = [];
                    this.toastService.show(error.error.message, 'error');
                }
            });
    }

    loadRegions(): void {
        this.regionService.getRegionsForFilter()
            .subscribe({
                next: (data: Region[]) => {
                    this.regions = Array.isArray(data) ? data : [];
                },
                error: (error: Error) => {
                    this.regions = [];
                    this.toastService.show(error.error.message, 'error');
                }
            });
    }

    // Button Handlers

    updateStats(): void {
        this.isUpdating = true;
        this.statsService.updateStats().subscribe({
            next: (response) => {
                this.isUpdating = false;
                this.toastService.show('Statistika yeniləndi', 'success');
            },
            error: (error: Error) => {
                this.isUpdating = false;
                this.toastService.show(`${error.error.message}`, 'error');
            }
        });
    }

    updateAllStats(): void {
        this.isUpdatingAll = true;
        this.toastService.show('Bütün tədris ili üçün statistika yenilənir. Bu bir neçə dəqiqə çəkə bilər...', 'info', 10000);

        this.statsService.updateAllStats().subscribe({
            next: (response) => {
                this.isUpdatingAll = false;
                this.toastService.show('Bütün tədris ili üçün statistika uğurla yeniləndi!', 'success');
                this.loadMonthStudentsStats();
            },
            error: (error: Error) => {
                this.isUpdatingAll = false;
                this.toastService.show(`Xəta: ${error.error.message}`, 'error');
            }
        });
    }

    updateMonth(month: string) {
        this.selectedMonth = month;
        // Вызываем соответствующий метод в зависимости от активного таба
        if (this.selectedTabIndex === 0) {
            this.loadDevelopingStudentsStats();
        } else if (this.selectedTabIndex === 1) {
            this.loadStudentsOfMonthStats();
        } else if (this.selectedTabIndex === 2) {
            this.loadStudentsOfMonthByRepublicStats();
        }
        this.updateMonthLabels();
        // YENI_DUZELISLER_2026-09-17 п.9b: меняет фильтр (месяц) — URL должен это отражать.
        this.syncFiltersToUrl();
    }

    onTabChange(event: any): void {
        this.isloading = true;

        if (event.index === 0) {
            this.selectedTab = 'developingStudents';
            // Сбрасываем сортировку на дефолт этого таба — иначе остаётся 'score',
            // унаследованный от İlin-табов (3-7), и там его нет в columnMap
            this.sortActive = 'averageScore';
            this.sortDirection = 'desc';
            // Для месячной статистики загружаем школы и учителей для фильтров
            this.loadSchools();
            this.loadTeachers();
            this.loadDevelopingStudentsStats();
        } else if (event.index === 1) {
            this.selectedTab = 'studentsOfMonth';
            this.sortActive = 'averageScore';
            this.sortDirection = 'desc';
            // Для месячной статистики загружаем школы и учителей для фильтров
            this.loadSchools();
            this.loadTeachers();
            this.loadStudentsOfMonthStats();
        } else if (event.index === 2) {
            this.selectedTab = 'studentsOfMonthByRepublic';
            this.sortActive = 'score';
            this.sortDirection = 'desc';
            // Для месячной статистики загружаем школы и учителей для фильтров
            this.loadSchools();
            this.loadTeachers();
            this.loadStudentsOfMonthByRepublicStats();
        } else if (event.index === 3) {
            this.selectedTab = 'allStudents';
            // Сбрасываем сортировку для рейтинга по умолчанию (по баллу от большего к меньшему)
            this.sortActive = 'score';
            this.sortDirection = 'desc';
            // Для годовой статистики студентов тоже нужны фильтры
            this.loadSchools();
            this.loadTeachers();
            this.loadAllStudentsStats();
        } else if (event.index === 4) {
            this.selectedTab = 'allTeachers';
            // Сбрасываем сортировку для рейтинга по умолчанию (по баллу от большего к меньшему)
            this.sortActive = 'score';
            this.sortDirection = 'desc';
            // Для учителей нужны школы для фильтров
            this.loadSchools();
            this.loadTeachersStats();
        } else if (event.index === 5) {
            this.selectedTab = 'allSchools'
            // Сбрасываем сортировку для рейтинга по умолчанию (по баллу от большего к меньшему)
            this.sortActive = 'score';
            this.sortDirection = 'desc';
            this.loadSchoolsStats();
        } else if (event.index === 6) {
            this.selectedTab = 'allDistricts'
            // Сбрасываем сортировку для рейтинга по умолчанию (по баллу от большего к меньшему)
            this.sortActive = 'score';
            this.sortDirection = 'desc';
            this.loadDistrictsStats();
        } else if (event.index === 7) {
            this.selectedTab = 'allRegions'
            // Сбрасываем сортировку для рейтинга по умолчанию (по баллу от большего к меньшему)
            this.sortActive = 'score';
            this.sortDirection = 'desc';
            this.loadRegionsStats();
        }
    }

    onRegionSelectChanged(regionIds: string[]) {
        this.selectedRegionIds = regionIds;
        this.pageIndex = 0;
        // Выбор региона сужает список районов в соседнем селекте (иерархия сверху вниз,
        // по образцу связки район→школа)
        this.selectedDistrictIds = [];
        this.loadDistricts();

        if (this.isStudentMonthTab()) {
            this.loadSchools();
            this.loadTeachers();
            if (this.selectedTabIndex === 0) {
                this.loadDevelopingStudentsStats();
            } else if (this.selectedTabIndex === 1) {
                this.loadStudentsOfMonthStats();
            } else if (this.selectedTabIndex === 2) {
                this.loadStudentsOfMonthByRepublicStats();
            }
        }
        else if (this.selectedTab === 'allStudents') {
            this.loadSchools();
            this.loadTeachers();
            this.loadAllStudentsStats();
        }
        else if (this.selectedTab === 'allTeachers') {
            this.loadSchools();
            this.loadTeachersStats();
        }
        else if (this.selectedTab === 'allSchools') {
            this.loadSchoolsStats();
        }
        else if (this.selectedTab === 'allDistricts') {
            this.loadDistrictsStats();
        }
        this.syncFiltersToUrl();
    }

    onDistrictSelectChanged(districtIds: string[]) {
        this.selectedDistrictIds = districtIds;
        this.pageIndex = 0;
        if (this.isStudentMonthTab()) {
            this.loadSchools();
            this.loadTeachers();
            // Вызываем соответствующий метод в зависимости от активного таба
            if (this.selectedTabIndex === 0) {
                this.loadDevelopingStudentsStats();
            } else if (this.selectedTabIndex === 1) {
                this.loadStudentsOfMonthStats();
            } else if (this.selectedTabIndex === 2) {
                this.loadStudentsOfMonthByRepublicStats();
            }
        }
        else if (this.selectedTab === 'allStudents') {
            this.loadSchools();
            this.loadTeachers();
            this.loadAllStudentsStats();
        }
        else if (this.selectedTab === 'allTeachers') {
            this.loadSchools();
            this.loadTeachersStats();
        }
        else if (this.selectedTab === 'allSchools') {
            this.loadSchoolsStats();
        }
        this.syncFiltersToUrl();
    }

    onSchoolSelectChanged(schoolIds: string[]) {
        this.selectedSchoolIds = schoolIds;
        this.pageIndex = 0;
        if (this.isStudentMonthTab()) {
            this.loadTeachers();
            this.loadMonthStudentsStats();
        }
        else if (this.selectedTab === 'allStudents') {
            this.loadTeachers();
            this.loadAllStudentsStats();
        }
        else if (this.selectedTab === 'allTeachers') {
            this.loadTeachersStats();
        }
        this.syncFiltersToUrl();
    }

    onTeacherSelectChanged(teacherIds: string[]) {
        this.selectedTeacherIds = teacherIds;
        this.pageIndex = 0;
        if (this.isStudentMonthTab()) {
            this.loadMonthStudentsStats();
        }
        else if (this.selectedTab === 'allStudents') {
            this.loadAllStudentsStats();
        }
        this.syncFiltersToUrl();
    }

    onGradeSelectChanged(grades: number[]) {
        this.selectedGrades = grades;
        this.pageIndex = 0;
        if (this.isStudentMonthTab()) {
            this.loadMonthStudentsStats();
        }
        else if (this.selectedTab === 'allStudents') {
            this.loadAllStudentsStats();
        }
        this.syncFiltersToUrl();
    }

    onLevelSelectChanged(levels: string[]) {
        this.selectedLevels = levels;
        if (this.isStudentMonthTab()) {
            this.loadMonthStudentsStats();
        }
        this.syncFiltersToUrl();
    }

    // IMTAHAN_NOVLERI_TASK.md §6 — смена типа экзамена на /type-ratings. Сбрасываем «Pillə»
    // (коды уровней у другой шкалы могут не совпадать со старыми) и страницу, пересобираем
    // levelOptions под новую шкалу, перезагружаем текущую вкладку — как и другие фильтры выше.
    onExamTypeChanged(id: number | null): void {
        this.selectedExamTypeId = id;
        this.selectedLevels = [];
        this.pageIndex = 0;
        this.rebuildLevelOptions();
        this.reloadCurrentTab();
        this.syncFiltersToUrl();
    }

    // Набор опций «Pillə»: на /stats (!examTypeSelectable) — всегда DEFAULT_LEVEL_OPTIONS, байт
    // в байт как раньше. На /type-ratings — шкала выбранного типа экзамена, отсортированная по
    // rank; если тип/шкала не нашлись — тот же дефолт.
    private rebuildLevelOptions(): void {
        if (!this.examTypeSelectable) {
            this.levelOptions = DEFAULT_LEVEL_OPTIONS;
            return;
        }
        const levelScaleId = this.examTypes.find(t => t.id === this.selectedExamTypeId)?.levelScaleId;
        const scale = levelScaleId != null ? this.levelScales.find(s => s.id === levelScaleId) : undefined;
        this.levelOptions = scale
            ? [...scale.bands].sort((a, b) => a.rank - b.rank).map(b => ({ label: b.nameAz, value: b.code }))
            : DEFAULT_LEVEL_OPTIONS;
    }

    // IMTAHAN_NOVLERI_TASK.md §6 — подмешивается в params каждого запроса за данными рейтингов
    // (не справочников для фильтров — те про списки сущностей, не про сами рейтинги). На /stats
    // (!examTypeSelectable) всегда {} — запросы уходят ровно как раньше, без examTypeId.
    private examTypeParams(): Pick<FilterParams, 'examTypeId'> {
        return this.examTypeSelectable && this.selectedExamTypeId != null
            ? { examTypeId: this.selectedExamTypeId }
            : {};
    }

    // /stats и /type-ratings — один и тот же компонент, но со своим базовым путём для URL
    // (syncFiltersToUrl/buildFilterQueryParams) и навигацией к карточке ученика.
    get basePath(): string {
        return this.examTypeSelectable ? '/type-ratings' : '/stats';
    }

    /**
     * YENI_DUZELISLER_2026-09-17 п.9b: полный набор текущих фильтров/вкладки/сортировки/страницы —
     * вынесено из openStudentDetails() в отдельный метод, теперь используется ещё и syncFiltersToUrl().
     */
    private buildFilterQueryParams(): Params {
        return {
            regionIds: this.selectedRegionIds.length > 0 ? this.selectedRegionIds.join(",") : undefined,
            districtIds: this.selectedDistrictIds.length > 0 ? this.selectedDistrictIds.join(",") : undefined,
            schoolIds: this.selectedSchoolIds.length > 0 ? this.selectedSchoolIds.join(",") : undefined,
            teacherIds: this.selectedTeacherIds.length > 0 ? this.selectedTeacherIds.join(",") : undefined,
            grades: this.selectedGrades.length > 0 ? this.selectedGrades.join(",") : undefined,
            levels: this.selectedLevels.length > 0 ? this.selectedLevels.join(",") : undefined,
            search: this.searchString || undefined,
            month: this.selectedMonth,
            // Учебный год тоже часть фильтра: без него «Geri» возвращал на текущий год, и таблица
            // выглядела пустой/чужой (01.09.2026 — год переключился на ещё не начавшийся).
            academicYear: this.selectedAcademicYear,
            tab: this.selectedTab,
            sortActive: this.sortActive,
            sortDirection: this.sortDirection,
            pageSize: this.pageSize,
            studentsPageSize: this.studentsPageSize,
            pageIndex: this.pageIndex,
            // IMTAHAN_NOVLERI_TASK.md §6 — только на /type-ratings; на /stats всегда undefined,
            // поле не попадает в URL (как и раньше).
            examTypeId: this.examTypeSelectable ? this.selectedExamTypeId ?? undefined : undefined,
        };
    }

    /**
     * YENI_DUZELISLER_2026-09-17 п.9b: URL-строка /stats держит текущие фильтры — иначе
     * «назад» браузера / Location.back() отдают голый /stats без фильтра (жалоба 01.09.2026).
     * Именно Location.replaceState, не router.navigate: навигация заново дёрнула бы подписку
     * на queryParams (см. ngOnInit выше) и вызвала повторную загрузку данных; replaceState только
     * подменяет URL в ТЕКУЩЕЙ записи истории браузера, а восстановление при возврате идёт через
     * уже существующую подписку на queryParams.
     */
    private syncFiltersToUrl(): void {
        // Ролевые ветки setupUserContext() приходят асинхронно — если пользователь уже успел уйти
        // с этой страницы (кликнул ученика), переписывать чужой URL нельзя. basePath() — /stats
        // или /type-ratings, в зависимости от режима (IMTAHAN_NOVLERI_TASK.md §6); startsWith
        // покрывает и URL с query-строкой (/stats?tab=... тоже начинается с /stats).
        if (!this.router.url.startsWith(this.basePath)) return;
        const tree = this.router.createUrlTree([this.basePath], { queryParams: this.buildFilterQueryParams() });
        this.location.replaceState(this.router.serializeUrl(tree));
    }

    openStudentDetails(studentId: string): void {
        const queryParams = {
            ...this.buildFilterQueryParams(),
            source: this.examTypeSelectable ? 'type-ratings' : 'stats',
        };

        this.router.navigate(['/students', studentId], { queryParams });
    }

    onPageChange(event: PaginationEvent): void {
        this.pageIndex = event.pageIndex;
        this.isloading = true;

        if (this.selectedTab === 'allStudents') {
            this.studentsPageSize = event.pageSize;
            this.loadAllStudentsStats();
        }
        else if (this.selectedTab === 'allTeachers') {
            this.pageSize = event.pageSize;
            this.loadTeachersStats();
        }
        else if (this.selectedTab === 'allSchools') {
            this.pageSize = event.pageSize;
            this.loadSchoolsStats();
        }
        this.syncFiltersToUrl();
    }

    onSortChange(sortState: { column: string; direction: 'asc' | 'desc' }): void {
        this.pageIndex = 0; // Сбрасываем страницу

        this.sortDirection = sortState.direction;
        this.sortActive = sortState.column;

        if (this.isStudentMonthTab()) {
            this.loadMonthStudentsStats();
        }
        else if (this.selectedTab === 'allStudents') {
            this.loadAllStudentsStats();
        }
        else if (this.selectedTab === 'allTeachers') {
            this.loadTeachersStats();
        }
        else if (this.selectedTab === 'allSchools') {
            this.loadSchoolsStats();
        }
        else if (this.selectedTab === 'allDistricts') {
            this.loadDistrictsStats();
        }
        else if (this.selectedTab === 'allRegions') {
            this.loadRegionsStats();
        }
        this.syncFiltersToUrl();
    }

    onSearchChange(searchString: string) {
        this.pageIndex = 0; // Сбрасываем страницу
        this.searchString = searchString;
        if (this.isStudentMonthTab()) {
            this.loadMonthStudentsStats();
        } else if (this.selectedTab === 'allStudents') {
            this.loadAllStudentsStats();
        } else if (this.selectedTab === 'allTeachers') {
            this.loadTeachersStats();
        } else if (this.selectedTab === 'allSchools') {
            this.loadSchoolsStats();
        } else if (this.selectedTab === 'allDistricts') {
            this.loadDistrictsStats();
        } else if (this.selectedTab === 'allRegions') {
            this.loadRegionsStats();
        }
        this.syncFiltersToUrl();
    }

    exportToExcel(tableName: 'developingStudents' | 'studentsOfMonth' | 'studentsOfMonthByRepublic' | 'allStudents' | 'allTeachers' | 'allSchools' | 'allDistricts' | 'allRegions' | string) {
        switch (tableName) {
            // Tabs 0-2 keep the full, already-loaded array in memory (client-side pagination,
            // TABLES_STANDARD_TASK.md §3.4) — no extra request needed, export is instant.
            case 'developingStudents':
                this.downloadExcelSheet(this.excelService.formatStudentData(this.stats.developingStudents || [], this.developingStudentColumns), `İE şagirdlər (${this.selectedMonth})`);
                return;
            case 'studentsOfMonth':
                this.downloadExcelSheet(this.excelService.formatStudentData(this.stats.studentsOfMonth || [], this.monthStudentColumns), `AŞ (${this.selectedMonth})`);
                return;
            case 'studentsOfMonthByRepublic':
                this.downloadExcelSheet(this.excelService.formatStudentData(this.stats.studentsOfMonthByRepublic || [], this.monthStudentColumns), `AŞ respublika üzrə (${this.selectedMonth})`);
                return;
            // Tabs 3-7 only hold the current page in memory (server pagination) — exporting
            // `stats.students` etc. directly would silently truncate the file to `pageSize`
            // rows (TABLES_STANDARD_TASK.md §3.5). Fetch the full filtered/sorted set instead.
            case 'allStudents':
                this.exportAllStudents();
                return;
            case 'allTeachers':
                this.exportAllTeachers();
                return;
            case 'allSchools':
                this.exportAllSchools();
                return;
            case 'allDistricts':
                this.exportAllDistricts();
                return;
            case 'allRegions':
                this.exportAllRegions();
                return;
        }
    }

    /** OOXML запрещает : \ / ? * [ ] в имени листа — учебный год приходит как «2025/2026»,
     *  слэш из него нужно вычистить. Без этого book_append_sheet кидает исключение прямо
     *  внутри subscribe(next), и экспорт молча ничего не скачивает (док. 26.08.2026, п.5).
     *  (После П.4 в самих названиях табов слэша больше нет, но год его всё ещё содержит.) */
    private sanitizeSheetName(name: string): string {
        return name.replace(/[:\\/?*[\]]/g, '-');
    }

    private downloadExcelSheet(rows: any[], sheetName: string): void {
        const safeName = this.sanitizeSheetName(sheetName);
        const workbook = XLSX.utils.book_new();
        const sheet = XLSX.utils.json_to_sheet(rows);
        this.excelService.formatHeaders(sheet);
        // XLSX внутренние имена листов ограничены 31 символом (спецификация OOXML) — полное
        // имя всё равно становится именем файла ниже, обрезаем только вкладку.
        XLSX.utils.book_append_sheet(workbook, sheet, safeName.slice(0, 31));
        XLSX.writeFile(workbook, `${safeName}.xlsx`);
    }

    /** Same filters/sort as the on-screen page, but page 1 at export size — see TABLE_EXPORT_PAGE_SIZE. */
    private buildExportBaseParams(): FilterParams {
        const params: FilterParams = {
            page: 1,
            size: TABLE_EXPORT_PAGE_SIZE,
            sortColumn: this.sortActive || 'score',
            sortDirection: this.sortDirection || 'desc',
            search: this.searchString || undefined,
            academicYear: this.selectedAcademicYear,
            ...this.examTypeParams(),
            ratedOnly: true,
        };
        // Иначе экспорт с включённым фильтром «Ay» тихо выгрузил бы годовые данные вместо
        // месячных — тот же фильтр, что и у таблицы на экране (п.10 ТЗ 04.09.2026).
        if (this.selectedYearlyMonth) {
            params.month = this.selectedYearlyMonthParam;
        }
        return params;
    }

    private exportAllStudents(): void {
        const params: FilterParams = {
            ...this.buildExportBaseParams(),
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
        };
        this.isExportingExcel = true;
        this.studentService.getStudents(params).subscribe({
            next: (response) => {
                this.isExportingExcel = false;
                const data = ResponseHandlerUtil.extractPaginatedData<Student>(response).data || [];
                this.downloadExcelSheet(this.excelService.formatAllStudentData(data, this.displayedStudentColumns), `İlin şagirdləri ${this.academicYearLabel(this.selectedAcademicYear)}`);
            },
            error: (error: any) => {
                this.isExportingExcel = false;
                this.toastService.show(error?.error?.message ?? 'Excel yaradılarkən xəta baş verdi', 'error');
            }
        });
    }

    private exportAllTeachers(): void {
        const params: FilterParams = {
            ...this.buildExportBaseParams(),
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
        };
        this.isExportingExcel = true;
        this.statsService.getTeachersStats(params).subscribe({
            next: (response: any) => {
                this.isExportingExcel = false;
                const data = ResponseHandlerUtil.extractPaginatedData<Teacher>(response).data || [];
                this.downloadExcelSheet(this.excelService.formatTeacherData(data, this.displayedTeacherColumns), `İlin müəllimləri ${this.academicYearLabel(this.selectedAcademicYear)}`);
            },
            error: (error: any) => {
                this.isExportingExcel = false;
                this.toastService.show(error?.error?.message ?? 'Excel yaradılarkən xəta baş verdi', 'error');
            }
        });
    }

    private exportAllSchools(): void {
        const params: FilterParams = {
            ...this.buildExportBaseParams(),
            regionIds: this.selectedRegionIds.join(","),
            districtIds: this.selectedDistrictIds.join(","),
            schoolIds: this.selectedSchoolIds.join(","),
            teacherIds: this.selectedTeacherIds.join(","),
            grades: this.selectedGrades.join(","),
        };
        this.isExportingExcel = true;
        this.statsService.getSchoolsStats(params).subscribe({
            next: (response) => {
                this.isExportingExcel = false;
                const data = ResponseHandlerUtil.extractPaginatedData<School>(response).data || [];
                this.downloadExcelSheet(this.excelService.formatSchoolData(data, this.displayedSchoolColumns), `İlin məktəbləri ${this.academicYearLabel(this.selectedAcademicYear)}`);
            },
            error: (error: any) => {
                this.isExportingExcel = false;
                this.toastService.show(error?.error?.message ?? 'Excel yaradılarkən xəta baş verdi', 'error');
            }
        });
    }

    private exportAllDistricts(): void {
        const params: FilterParams = {
            ...this.buildExportBaseParams(),
            regionIds: this.selectedRegionIds.join(","),
        };
        this.isExportingExcel = true;
        this.statsService.getDistrictsStats(params).subscribe({
            next: (response: any) => {
                this.isExportingExcel = false;
                const data = ResponseHandlerUtil.extractPaginatedData<District>(response).data || [];
                this.downloadExcelSheet(this.excelService.formatDistrictData(data, this.displayedDistrictColumns), `İlin təhsil sektorları ${this.academicYearLabel(this.selectedAcademicYear)}`);
            },
            error: (error: any) => {
                this.isExportingExcel = false;
                this.toastService.show(error?.error?.message ?? 'Excel yaradılarkən xəta baş verdi', 'error');
            }
        });
    }

    private exportAllRegions(): void {
        const params: FilterParams = this.buildExportBaseParams();
        this.isExportingExcel = true;
        this.statsService.getRegionsStats(params).subscribe({
            next: (response: any) => {
                this.isExportingExcel = false;
                const data = ResponseHandlerUtil.extractPaginatedData<Region>(response).data || [];
                this.downloadExcelSheet(this.excelService.formatRegionData(data, this.displayedRegionColumns), `İlin regional idarələri ${this.academicYearLabel(this.selectedAcademicYear)}`);
            },
            error: (error: any) => {
                this.isExportingExcel = false;
                this.toastService.show(error?.error?.message ?? 'Excel yaradılarkən xəta baş verdi', 'error');
            }
        });
    }

    selectTab(index: number): void {
        this.selectedTabIndex = index;
        this.pageIndex = 0;
        this.onTabChange({ index, tab: { textLabel: this.tabs[index].label } });
        // YENI_DUZELISLER_2026-09-17 п.9b: единственная точка входа смены вкладки (клик по табу,
        // drill-down goBack()/onXRowClick — все они заканчиваются здесь) — синк URL один раз.
        this.syncFiltersToUrl();
    }

    /** Tab chosen by the user. A name typed for students means nothing among schools, so the search
     *  survives only between tabs that list the same kind of rows. */
    onTabSelected(index: number): void {
        const kind = (tab: string) => this.monthTabKeys.includes(tab) ? 'allStudents' : tab;
        const nextTab = this.tabs[index]?.key;
        if (nextTab && kind(nextTab) !== kind(this.selectedTab)) this.searchString = '';
        this.selectTab(index);
    }

    /** Saves the state for the in-tab «Geri»; the search belongs to the rows being left. */
    private rememberStateForDrillDown(): void {
        this.navigationHistory.push({
            tabIndex: this.selectedTabIndex,
            regionIds: [...this.selectedRegionIds],
            districtIds: [...this.selectedDistrictIds],
            schoolIds: [...this.selectedSchoolIds],
            teacherIds: [...this.selectedTeacherIds],
            search: this.searchString
        });
        this.searchString = '';
    }

    // Navigation between stats tabs with filtering
    onRegionRowClick(regionId: string): void {
        this.rememberStateForDrillDown();

        // Navigate to Districts Year tab (index 6) with region filter
        this.selectedRegionIds = [regionId];
        this.selectedDistrictIds = [];
        this.selectedSchoolIds = [];
        this.selectedTeacherIds = [];
        this.loadDistricts();
        this.selectTab(6); // Districts Year tab
    }

    onDistrictRowClick(districtId: string): void {
        this.rememberStateForDrillDown();

        // Navigate to Schools Year tab (index 5) with district filter
        this.selectedDistrictIds = [districtId];
        this.selectedSchoolIds = [];
        this.selectedTeacherIds = [];
        this.selectTab(5); // Schools Year tab
    }

    onSchoolRowClick(schoolId: string): void {
        this.rememberStateForDrillDown();

        // Navigate to Teachers Year tab (index 4) with school filter
        this.selectedSchoolIds = [schoolId];
        this.selectedTeacherIds = [];
        this.selectTab(4); // Teachers Year tab
    }

    onTeacherRowClick(teacherId: string): void {
        this.rememberStateForDrillDown();

        // Navigate to Students Year tab (index 3) with teacher filter
        this.selectedTeacherIds = [teacherId];
        this.selectTab(3); // Students Year tab
    }

    // Check if we can navigate back
    canGoBack(): boolean {
        return this.navigationHistory.length > 0;
    }

    // Navigate back to previous tab with restored filters
    // YENI_DUZELISLER_2026-09-17 п.9a: это drill-down "Geri" ВНУТРИ вкладок (иерархия
    // регион→район→школа→учитель→ученик, свой navigationHistory-массив выше) — не путать со
    // страничной goBackToReferrer() ниже (та возвращает туда, откуда пришли на /stats, как на
    // /statistics). Здесь уже заканчивается вызовом selectTab() — он сам синхронизирует URL
    // (см. syncFiltersToUrl() в конце selectTab()), второй раз вызывать не нужно.
    goBack(): void {
        if (this.navigationHistory.length === 0) {
            return;
        }

        const previousState = this.navigationHistory.pop()!;

        // Restore filter state
        this.selectedRegionIds = previousState.regionIds;
        this.selectedDistrictIds = previousState.districtIds;
        this.selectedSchoolIds = previousState.schoolIds;
        this.selectedTeacherIds = previousState.teacherIds;
        this.searchString = previousState.search;
        this.loadDistricts();

        // Navigate to previous tab
        this.selectTab(previousState.tabIndex);
    }

    /** YENI_DUZELISLER_2026-09-17 п.9a: страничная "Geri" — вернуться туда, откуда пришли на
     *  /stats (как на /statistics), а не drill-down внутри вкладок (см. goBack() выше, другое имя
     *  намеренно). Точная копия statistics-main.component.ts::goBack(). */
    goBackToReferrer(): void {
        if (this.navigationHistoryService.canGoBack()) this.navigationHistoryService.back();
        else this.router.navigate(['/panel']);
    }

    ngOnDestroy(): void {
        console.log('StatsComponent destroyed - stopping all requests');
        // Можно добавить отписку от активных подписок если нужно
    }
}
