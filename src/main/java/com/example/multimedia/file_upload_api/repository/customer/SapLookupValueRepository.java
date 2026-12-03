package com.example.multimedia.file_upload_api.repository.customer;

import com.example.multimedia.file_upload_api.entity.customer.SapLookupValue;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SapLookupValueRepository extends JpaRepository<SapLookupValue, Long> {

    List<SapLookupValue> findBySuperAdminIdAndLookupType(Long superAdminId, String lookupType);

    List<SapLookupValue> findBySuperAdminIdAndIsActiveTrueOrderByLookupTypeAscCodeAsc(Long superAdminId);

    List<SapLookupValue> findBySuperAdminIdAndLookupTypeAndIsActiveTrue(Long superAdminId, String lookupType);

    List<SapLookupValue> findBySuperAdminId(Long superAdminId);
}
