import { Component, EventEmitter, Input, Output, TemplateRef, ViewChild } from '@angular/core';
import { ButtonComponent } from '../../../../shared/components/ui/button/button.component';
import { DataTableComponent, TableColumn, PaginationEvent } from '../../../../shared/components/ui/data-table/data-table.component';
import { TABLE_PAGE_SIZE_DEFAULT } from '../../../../shared/components/ui/data-table/table-defaults';
import { LucideAngularModule, Download, User } from 'lucide-angular';
import { formatScorePercentOrTotal } from '../../../../core/utils/score-percent.util';

/**
 * Renders one of the three month-based rating tabs (developing / month / month-republic).
 * The backend for these tabs returns the full, already-sorted list — no server pagination
 * (see TABLES_STANDARD_TASK.md §3.4) — so paging here is a client-side slice of `dataSource`.
 * Sorting still triggers a server refetch via `sortChanged`, same as before.
 */
@Component({
    selector: 'app-month-student-rating-table',
    imports: [ButtonComponent, DataTableComponent, LucideAngularModule],
    templateUrl: './month-student-rating-table.component.html'
})
export class MonthStudentRatingTableComponent {
    @Input() title = '';
    @Input() dataSource: any[] = [];
    @Input() columns: string[] = [];
    @Input() tableName: 'developingStudents' | 'studentsOfMonth' | 'studentsOfMonthByRepublic' = 'developingStudents';
    @Input() isLoading = false;
    @Input() fullscreen = false;

    @Output() sortChanged = new EventEmitter<{ column: string; direction: 'asc' | 'desc' }>();
    @Output() rowClicked: EventEmitter<string> = new EventEmitter<string>();
    @Output() excelExport: EventEmitter<string> = new EventEmitter<string>();

    readonly Download = Download;
    readonly User = User;

    @ViewChild('avatarCell', { static: true }) avatarCellTemplate!: TemplateRef<{ $implicit: any; row: any }>;

    pageIndex = 0;
    pageSize = TABLE_PAGE_SIZE_DEFAULT;
    sortBy = '';
    sortDirection: 'asc' | 'desc' = 'asc';

    private readonly columnDefinitions = new Map<string, TableColumn>([
        ['level', { key: 'level', label: 'Pillə', sortable: true, field: 'level', formatter: (v) => v || '-' }],
        ['code', { key: 'code', label: 'İş nömrəsi', sortable: true, field: 'studentData.code' }],
        // YENI_DUZELISLER_2026-09-17 п.8: заголовок колонки упрощён, ключ 'fullname' не менялся.
        ['fullname', { key: 'fullname', label: 'Şagird', sortable: true, field: 'studentData.fullname' }],
        // Customer, 24.12.2026: "Bal faizi" → "Düzgün cavab faizi"; sortable оставлен — сортировка
        // серверная, по sr.total_score, formatter только меняет отображаемое значение.
        ['totalScore', { key: 'totalScore', label: 'Düzgün cavab faizi', sortable: true, field: 'totalScore', formatter: (_, row) => formatScorePercentOrTotal(row) }],
        // Класс НА МОМЕНТ РЕЗУЛЬТАТА (row.grade, sr.grade на бэке), не studentData.grade — тот
        // живой класс ученика, после повышения он врёт задним числом (SINIF_TARIXCESI_TASK.md §3.2).
        ['grade', { key: 'grade', label: 'Sinifi', sortable: true, field: 'grade' }],
        // YENI_DUZELISLER_2026-09-17 п.3: "Müəllimi" как заголовок колонки «учитель ученика» → "Layihə müəllimi".
        ['teacher', { key: 'teacher', label: 'Layihə müəllimi', sortable: true, field: 'studentData.teacher.fullname' }],
        ['school', { key: 'school', label: 'Məktəbi', sortable: true, field: 'studentData.school.name' }],
        ['district', { key: 'district', label: 'Təhsil sektoru', sortable: true, field: 'studentData.district.name' }],
        ['averageScore', { key: 'averageScore', label: 'Orta reytinq xalı', sortable: true, field: 'studentData.averageScore' }],
        ['place', { key: 'place', label: 'Yer', sortable: true, field: 'place' }],
        ['score', { key: 'score', label: 'Reytinq xalı', sortable: true, field: 'score' }]
    ]);

    // Avatar column is always shown first, regardless of the user's column selection —
    // matches the previous student-rating-table behaviour.
    get columns_(): TableColumn[] {
        const avatarColumn: TableColumn = {
            key: 'avatar',
            label: 'Şəkil',
            sortable: false,
            width: '80px',
            field: 'studentData.avatarUrl',
            cellTemplate: this.avatarCellTemplate
        };
        return [avatarColumn, ...this.columns
            .map(key => this.columnDefinitions.get(key))
            .filter((c): c is TableColumn => !!c)];
    }

    get pagedData(): any[] {
        const start = this.pageIndex * this.pageSize;
        return this.dataSource.slice(start, start + this.pageSize);
    }

    get totalCount(): number {
        return this.dataSource.length;
    }

    onSort(event: { column: string; direction: 'asc' | 'desc' }): void {
        this.sortBy = event.column;
        this.sortDirection = event.direction;
        this.pageIndex = 0;
        this.sortChanged.emit(event);
    }

    onPageChange(event: PaginationEvent): void {
        this.pageIndex = event.pageIndex;
        this.pageSize = event.pageSize;
    }

    onRowClick(row: any): void {
        this.rowClicked.emit(String(row.studentData.id));
    }

    onExportToExcel(): void {
        this.excelExport.emit(this.tableName);
    }
}
