package com.example.multimedia.file_upload_api.controller.customer;

import com.example.multimedia.file_upload_api.dto.ServiceResponse;
import com.example.multimedia.file_upload_api.service.customer.SapLookupService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** SAP check tables for the customer master, loaded from an Excel export of SAP. */
@RestController
@RequestMapping("/api/sap-lookups")
public class SapLookupController {

    @Autowired
    private SapLookupService sapLookupService;

    /** What the portal holds per SAP table: number of active values and when it was last uploaded. */
    @GetMapping("/summary")
    public ResponseEntity<ServiceResponse> summary() {
        return ResponseEntity.ok(sapLookupService.summary());
    }

    /** Empty workbook with one sheet per SAP table. */
    @GetMapping("/template")
    public ResponseEntity<byte[]> template() throws java.io.IOException {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"sap-customer-tables-template.xlsx\"");
        return ResponseEntity.ok().headers(headers).body(sapLookupService.template());
    }

    /** Loads the workbook. Restricted to the super admin in SecurityConfig. */
    @PostMapping("/upload")
    public ResponseEntity<ServiceResponse> upload(@RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(sapLookupService.upload(file));
    }
}
