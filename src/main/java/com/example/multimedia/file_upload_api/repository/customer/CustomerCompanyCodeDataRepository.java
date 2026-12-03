package com.example.multimedia.file_upload_api.repository.customer;

import com.example.multimedia.file_upload_api.entity.customer.CustomerCompanyCodeData;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerCompanyCodeDataRepository extends JpaRepository<CustomerCompanyCodeData, Long> {

    List<CustomerCompanyCodeData> findByProfile_CustomerBpProfileIdOrderByCompanyCodeAsc(Long profileId);

    Optional<CustomerCompanyCodeData> findByProfile_CustomerBpProfileIdAndCompanyCode(Long profileId, String companyCode);

    long countByProfile_CustomerBpProfileId(Long profileId);
}
