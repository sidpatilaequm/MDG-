package com.example.multimedia.file_upload_api.service.customer;

import com.example.multimedia.file_upload_api.dto.ServiceResponse;
import com.example.multimedia.file_upload_api.entity.customer.SapLookupValue;
import com.example.multimedia.file_upload_api.entity.customer.SapSalesArea;
import com.example.multimedia.file_upload_api.repository.customer.SapLookupValueRepository;
import com.example.multimedia.file_upload_api.repository.customer.SapSalesAreaRepository;
import com.example.multimedia.file_upload_api.service.CurrentUserService;
import com.example.multimedia.file_upload_api.util.BpFieldCatalog;
import com.example.multimedia.file_upload_api.utils.AppConstants;
import com.example.multimedia.file_upload_api.utils.ServiceControllerUtils;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * SAP check tables in the portal: sales areas and the value lists behind the customer master
 * fields (sales district, customer group, sales office, sales group, customer group 1 to 5, ...).
 *
 * They are loaded from one Excel workbook exported from SAP. The workbook has a sheet "SalesAreas"
 * and one sheet per check table, named with the key of BpFieldCatalog.LOOKUP_TYPES. A sheet that
 * is in the workbook with data replaces that table here: new values are added, changed
 * descriptions updated, and values no longer in the sheet are made inactive (never deleted, so
 * customers that already use them keep their value). A sheet that is missing or has no data rows
 * leaves its table untouched.
 */
@Service
public class SapLookupService {

    private static final Logger logger = LoggerFactory.getLogger(SapLookupService.class);
    public static final String SALES_AREA_SHEET = "SalesAreas";
    private static final int MAX_ROWS_PER_SHEET = 20000;

    @Autowired
    private SapLookupValueRepository lookupRepository;

    @Autowired
    private SapSalesAreaRepository salesAreaRepository;

    @Autowired
    private CurrentUserService currentUserService;

    @Autowired
    private ServiceControllerUtils serviceControllerUtils;

    // ------------------------------------------------------------------ read

    /** Active values of every check table, by lookup type. */
    public Map<String, List<Map<String, Object>>> activeLookups(Long superAdminId) {
        Map<String, List<Map<String, Object>>> out = new LinkedHashMap<>();
        for (SapLookupValue v : lookupRepository.findBySuperAdminIdAndIsActiveTrueOrderByLookupTypeAscCodeAsc(superAdminId)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("code", v.getCode());
            row.put("description", v.getDescription());
            row.put("parentCode", v.getParentCode() == null ? "" : v.getParentCode());
            out.computeIfAbsent(v.getLookupType(), k -> new ArrayList<>()).add(row);
        }
        return out;
    }

    public List<Map<String, Object>> activeSalesAreas(Long superAdminId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (SapSalesArea a : salesAreaRepository
                .findBySuperAdminIdAndIsActiveTrueOrderBySalesOrgAscDistributionChannelAscDivisionAsc(superAdminId)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("salesOrg", a.getSalesOrg());
            row.put("salesOrgName", a.getSalesOrgName());
            row.put("distributionChannel", a.getDistributionChannel());
            row.put("distributionChannelName", a.getDistributionChannelName());
            row.put("division", a.getDivision());
            row.put("divisionName", a.getDivisionName());
            out.add(row);
        }
        return out;
    }

    /** Per check table: how many active values the portal has and when they were last loaded. */
    public ServiceResponse summary() {
        ServiceResponse response = new ServiceResponse();
        try {
            Long adminId = currentUserService.getOwningSuperAdminId();
            Map<String, Integer> counts = new HashMap<>();
            Map<String, LocalDateTime> last = new HashMap<>();
            for (SapLookupValue v : lookupRepository.findBySuperAdminId(adminId)) {
                if (Boolean.TRUE.equals(v.getIsActive())) {
                    counts.merge(v.getLookupType(), 1, Integer::sum);
                }
                if (v.getSyncedAt() != null && (last.get(v.getLookupType()) == null || v.getSyncedAt().isAfter(last.get(v.getLookupType())))) {
                    last.put(v.getLookupType(), v.getSyncedAt());
                }
            }
            List<Map<String, Object>> tables = new ArrayList<>();
            List<SapSalesArea> areas = salesAreaRepository.findBySuperAdminId(adminId);
            LocalDateTime areaLast = null;
            int areaCount = 0;
            for (SapSalesArea a : areas) {
                if (Boolean.TRUE.equals(a.getIsActive())) {
                    areaCount++;
                }
                if (a.getSyncedAt() != null && (areaLast == null || a.getSyncedAt().isAfter(areaLast))) {
                    areaLast = a.getSyncedAt();
                }
            }
            tables.add(tableRow(SALES_AREA_SHEET, "Sales areas", "TVTA", "", areaCount, areaLast));
            for (BpFieldCatalog.LookupType t : BpFieldCatalog.LOOKUP_TYPES.values()) {
                tables.add(tableRow(t.key(), t.label(), t.sapTable(), t.parentHelp(), counts.getOrDefault(t.key(), 0), last.get(t.key())));
            }
            response.addData("tables", tables);
            return serviceControllerUtils.prepareMobileResponseSuccessStatus(response, AppConstants.SUCCESSCODE, "SAP tables in the portal");
        } catch (Exception e) {
            logger.error("Failed to read the SAP table summary", e);
            return serviceControllerUtils.prepareMobileResponseErrorStatus(response, AppConstants.ERRORCODE,
                    "Could not read the SAP tables: " + e.getMessage());
        }
    }

    private Map<String, Object> tableRow(String sheet, String label, String sapTable, String parentHelp, int count, LocalDateTime last) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("sheet", sheet);
        row.put("label", label);
        row.put("sapTable", sapTable);
        row.put("parentHelp", parentHelp);
        row.put("activeValues", count);
        row.put("lastUploaded", last == null ? null : last.toString());
        return row;
    }

    // ------------------------------------------------------------------ template

    /** An empty workbook with the sheets and column headings the upload reads. */
    public byte[] template() throws IOException {
        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            CellStyle bold = wb.createCellStyle();
            Font font = wb.createFont();
            font.setBold(true);
            bold.setFont(font);
            CellStyle text = wb.createCellStyle();
            text.setDataFormat(wb.createDataFormat().getFormat("@"));      // codes such as 01 keep their leading zero

            Sheet readme = wb.createSheet("ReadMe");
            String[] notes = {
                    "SAP tables for the customer master",
                    "Fill a sheet with the export of the SAP table named below and upload the workbook in the portal.",
                    "A sheet with data replaces that table in the portal: values missing from the sheet become inactive.",
                    "A sheet left empty, or removed from the workbook, is not touched.",
                    "Keep the code columns formatted as Text so that codes such as 01 keep their leading zero.",
                    "Parent column: leave blank when the value is valid everywhere. Use one row per parent when a value has several.",
                    ""};
            int r = 0;
            for (String note : notes) {
                Cell c = readme.createRow(r++).createCell(0);
                c.setCellValue(note);
                if (r == 1) {
                    c.setCellStyle(bold);
                }
            }
            header(readme.createRow(r++), bold, "Sheet", "Contents", "SAP table", "Parent column");
            Row ar = readme.createRow(r++);
            ar.createCell(0).setCellValue(SALES_AREA_SHEET);
            ar.createCell(1).setCellValue("Sales areas");
            ar.createCell(2).setCellValue("TVTA (names from TVKOT, TVTWT, TSPAT)");
            for (BpFieldCatalog.LookupType t : BpFieldCatalog.LOOKUP_TYPES.values()) {
                Row row = readme.createRow(r++);
                row.createCell(0).setCellValue(t.key());
                row.createCell(1).setCellValue(t.label());
                row.createCell(2).setCellValue(t.sapTable());
                row.createCell(3).setCellValue(t.parentHelp());
            }
            readme.setColumnWidth(0, 26 * 256);
            readme.setColumnWidth(1, 34 * 256);
            readme.setColumnWidth(2, 30 * 256);
            readme.setColumnWidth(3, 90 * 256);

            Sheet areas = wb.createSheet(SALES_AREA_SHEET);
            header(areas.createRow(0), bold, "Sales Organization", "Sales Organization Name", "Distribution Channel",
                    "Distribution Channel Name", "Division", "Division Name");
            for (int c = 0; c < 6; c++) {
                areas.setDefaultColumnStyle(c, text);
                areas.setColumnWidth(c, 26 * 256);
            }
            for (BpFieldCatalog.LookupType t : BpFieldCatalog.LOOKUP_TYPES.values()) {
                Sheet s = wb.createSheet(t.key());
                if (t.hasParent()) {
                    header(s.createRow(0), bold, "Code", "Description", "Parent");
                } else {
                    header(s.createRow(0), bold, "Code", "Description");
                }
                for (int c = 0; c < 3; c++) {
                    s.setDefaultColumnStyle(c, text);
                    s.setColumnWidth(c, (c == 1 ? 44 : 18) * 256);
                }
            }
            wb.write(out);
            return out.toByteArray();
        }
    }

    private void header(Row row, CellStyle style, String... titles) {
        for (int i = 0; i < titles.length; i++) {
            Cell c = row.createCell(i);
            c.setCellValue(titles[i]);
            c.setCellStyle(style);
        }
    }

    // ------------------------------------------------------------------ upload

    @Transactional
    public ServiceResponse upload(MultipartFile file) {
        ServiceResponse response = new ServiceResponse();
        if (file == null || file.isEmpty()) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, "Choose the Excel workbook to upload.");
        }
        String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
        if (!name.endsWith(".xlsx")) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response,
                    "Upload an .xlsx workbook. Download the template to see the sheets it needs.");
        }
        Long adminId = currentUserService.getOwningSuperAdminId();
        LocalDateTime now = LocalDateTime.now();
        List<Map<String, Object>> results = new ArrayList<>();
        List<String> problems = new ArrayList<>();
        DataFormatter fmt = new DataFormatter();

        // Sheet names are matched without case, so "salesareas" or "Sales_District" still load.
        Map<String, String> known = new HashMap<>();
        known.put(SALES_AREA_SHEET.toLowerCase(Locale.ROOT), SALES_AREA_SHEET);
        for (String key : BpFieldCatalog.LOOKUP_TYPES.keySet()) {
            known.put(key.toLowerCase(Locale.ROOT), key);
        }

        try (InputStream is = file.getInputStream(); Workbook wb = new XSSFWorkbook(is)) {
            for (int i = 0; i < wb.getNumberOfSheets(); i++) {
                Sheet sheet = wb.getSheetAt(i);
                String sheetName = sheet.getSheetName().trim();
                if (sheetName.equalsIgnoreCase("ReadMe")) {
                    continue;
                }
                String key = known.get(sheetName.toLowerCase(Locale.ROOT).replace(' ', '_'));
                if (key == null) {
                    key = known.get(sheetName.toLowerCase(Locale.ROOT).replace(" ", ""));
                }
                if (key == null) {
                    problems.add("Sheet \"" + sheetName + "\" is not one of the template's sheets and was skipped.");
                    continue;
                }
                if (sheet.getLastRowNum() > MAX_ROWS_PER_SHEET) {
                    problems.add("Sheet \"" + sheetName + "\" has more than " + MAX_ROWS_PER_SHEET + " rows and was skipped.");
                    continue;
                }
                Map<String, Object> result = SALES_AREA_SHEET.equals(key)
                        ? loadSalesAreas(sheet, fmt, adminId, now, problems)
                        : loadLookup(sheet, fmt, key, adminId, now, problems);
                if (result != null) {
                    results.add(result);
                }
            }
        } catch (Exception e) {
            logger.error("SAP table upload failed", e);
            // Nothing is kept from a workbook that could not be read to the end.
            org.springframework.transaction.interceptor.TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            return serviceControllerUtils.prepareMobileResponseErrorStatus(response, AppConstants.ERRORCODE,
                    "The workbook could not be read, so nothing was changed: " + e.getMessage());
        }
        response.addData("sheets", results);
        response.addData("problems", problems);
        if (results.isEmpty()) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response,
                    "No sheet of the workbook had data to load. Nothing was changed.");
        }
        return serviceControllerUtils.prepareMobileResponseSuccessStatus(response, AppConstants.SUCCESSCODE,
                results.size() + " SAP table(s) loaded");
    }

    private String cell(Row row, int col, DataFormatter fmt) {
        if (row == null) {
            return "";
        }
        Cell c = row.getCell(col);
        return c == null ? "" : fmt.formatCellValue(c).trim();
    }

    private Map<String, Object> loadLookup(Sheet sheet, DataFormatter fmt, String type, Long adminId, LocalDateTime now,
                                           List<String> problems) {
        BpFieldCatalog.LookupType def = BpFieldCatalog.LOOKUP_TYPES.get(type);
        Map<String, SapLookupValue> existing = new HashMap<>();
        for (SapLookupValue v : lookupRepository.findBySuperAdminIdAndLookupType(adminId, type)) {
            existing.put(v.getCode() + "\u0001" + (v.getParentCode() == null ? "" : v.getParentCode()), v);
        }
        Set<String> seen = new HashSet<>();
        int added = 0, updated = 0, bad = 0;
        List<SapLookupValue> toSave = new ArrayList<>();
        for (int r = 1; r <= sheet.getLastRowNum(); r++) {
            Row row = sheet.getRow(r);
            String code = cell(row, 0, fmt).toUpperCase(Locale.ROOT);
            String description = cell(row, 1, fmt);
            String parent = def.hasParent() ? cell(row, 2, fmt).toUpperCase(Locale.ROOT).replace(" ", "") : "";
            if (code.isEmpty() && description.isEmpty()) {
                continue;
            }
            if (code.isEmpty() || code.length() > 40 || parent.length() > 60) {
                bad++;
                if (bad <= 5) {
                    problems.add(type + " row " + (r + 1) + ": the code is missing or too long; the row was skipped.");
                }
                continue;
            }
            String id = code + "\u0001" + parent;
            if (!seen.add(id)) {
                continue;                                   // the same code and parent twice: the first row counts
            }
            SapLookupValue v = existing.get(id);
            if (v == null) {
                v = new SapLookupValue();
                v.setSuperAdminId(adminId);
                v.setLookupType(type);
                v.setCode(code);
                v.setParentCode(parent);
                added++;
            } else if (!description.equals(v.getDescription()) || !Boolean.TRUE.equals(v.getIsActive())) {
                updated++;
            }
            v.setDescription(description.length() > 255 ? description.substring(0, 255) : description);
            v.setIsActive(true);
            v.setSyncedAt(now);
            toSave.add(v);
        }
        if (seen.isEmpty()) {
            return null;                                    // header only: the table is left as it is
        }
        int deactivated = 0;
        for (Map.Entry<String, SapLookupValue> e : existing.entrySet()) {
            if (!seen.contains(e.getKey()) && Boolean.TRUE.equals(e.getValue().getIsActive())) {
                e.getValue().setIsActive(false);
                toSave.add(e.getValue());
                deactivated++;
            }
        }
        lookupRepository.saveAll(toSave);
        return sheetResult(type, def.label(), seen.size(), added, updated, deactivated, bad);
    }

    private Map<String, Object> loadSalesAreas(Sheet sheet, DataFormatter fmt, Long adminId, LocalDateTime now, List<String> problems) {
        Map<String, SapSalesArea> existing = new HashMap<>();
        for (SapSalesArea a : salesAreaRepository.findBySuperAdminId(adminId)) {
            existing.put(a.getSalesOrg() + "/" + a.getDistributionChannel() + "/" + a.getDivision(), a);
        }
        Set<String> seen = new HashSet<>();
        int added = 0, updated = 0, bad = 0;
        List<SapSalesArea> toSave = new ArrayList<>();
        for (int r = 1; r <= sheet.getLastRowNum(); r++) {
            Row row = sheet.getRow(r);
            String org = cell(row, 0, fmt).toUpperCase(Locale.ROOT);
            String channel = cell(row, 2, fmt).toUpperCase(Locale.ROOT);
            String division = cell(row, 4, fmt).toUpperCase(Locale.ROOT);
            if (org.isEmpty() && channel.isEmpty() && division.isEmpty()) {
                continue;
            }
            if (org.isEmpty() || channel.isEmpty() || division.isEmpty() || org.length() > 4 || channel.length() > 2 || division.length() > 2) {
                bad++;
                if (bad <= 5) {
                    problems.add(SALES_AREA_SHEET + " row " + (r + 1)
                            + ": sales organization (4), distribution channel (2) and division (2) are all needed; the row was skipped.");
                }
                continue;
            }
            String id = org + "/" + channel + "/" + division;
            if (!seen.add(id)) {
                continue;
            }
            SapSalesArea a = existing.get(id);
            if (a == null) {
                a = new SapSalesArea();
                a.setSuperAdminId(adminId);
                a.setSalesOrg(org);
                a.setDistributionChannel(channel);
                a.setDivision(division);
                added++;
            } else {
                updated++;
            }
            a.setSalesOrgName(clip(cell(row, 1, fmt)));
            a.setDistributionChannelName(clip(cell(row, 3, fmt)));
            a.setDivisionName(clip(cell(row, 5, fmt)));
            a.setIsActive(true);
            a.setSyncedAt(now);
            toSave.add(a);
        }
        if (seen.isEmpty()) {
            return null;
        }
        int deactivated = 0;
        for (Map.Entry<String, SapSalesArea> e : existing.entrySet()) {
            if (!seen.contains(e.getKey()) && Boolean.TRUE.equals(e.getValue().getIsActive())) {
                e.getValue().setIsActive(false);
                toSave.add(e.getValue());
                deactivated++;
            }
        }
        salesAreaRepository.saveAll(toSave);
        return sheetResult(SALES_AREA_SHEET, "Sales areas", seen.size(), added, updated, deactivated, bad);
    }

    private String clip(String s) {
        return s.length() > 80 ? s.substring(0, 80) : s;
    }

    private Map<String, Object> sheetResult(String sheet, String label, int rows, int added, int updated, int deactivated, int bad) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sheet", sheet);
        m.put("label", label);
        m.put("rows", rows);
        m.put("added", added);
        m.put("updated", updated);
        m.put("deactivated", deactivated);
        m.put("skippedRows", bad);
        return m;
    }
}
