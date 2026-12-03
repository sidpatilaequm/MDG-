package com.example.multimedia.file_upload_api.entity.customer;

import jakarta.persistence.*;
import lombok.Data;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

/**
 * One value of an SAP check table (sales district, customer group, sales office, sales group,
 * customer group 1 to 5, payment terms, ...), loaded from the Excel export of SAP.
 *
 * lookupType is a key of BpFieldCatalog.LOOKUP_TYPES. parentCode is blank when the value is valid
 * everywhere; otherwise it is what the value is assigned to in SAP: a sales office is assigned to
 * a sales area "VKORG/VTWEG/SPART" (TVKBZ), a sales group to a sales office (TVBVK), a region to a
 * country. A value assigned to several parents has one row per parent.
 */
@Data
@Entity
@Table(name = "sap_lookup_value",
        uniqueConstraints = @UniqueConstraint(name = "uq_sap_lookup",
                columnNames = {"super_admin_id", "lookup_type", "code", "parent_code"}),
        indexes = @Index(name = "ix_sap_lookup_type", columnList = "super_admin_id, lookup_type"))
public class SapLookupValue {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "sap_lookup_value_id")
    private Long sapLookupValueId;

    @Column(name = "super_admin_id", nullable = false)
    private Long superAdminId;

    @Column(name = "lookup_type", nullable = false, length = 40)
    private String lookupType;

    @Column(name = "code", nullable = false, length = 40)
    private String code;

    @Column(name = "description", length = 255)
    private String description;

    @Column(name = "parent_code", nullable = false, length = 60)
    private String parentCode = "";

    @Column(name = "is_active")
    private Boolean isActive = true;

    @Column(name = "synced_at")
    private LocalDateTime syncedAt;

    @CreationTimestamp
    @Column(name = "created_date", updatable = false)
    private LocalDateTime createdDate;

    @UpdateTimestamp
    @Column(name = "modified_date")
    private LocalDateTime modifiedDate;
}
