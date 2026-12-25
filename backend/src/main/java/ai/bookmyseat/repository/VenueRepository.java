package ai.bookmyseat.repository;

import ai.bookmyseat.entity.Venue;
import org.springframework.data.jpa.repository.JpaRepository;

public interface VenueRepository extends JpaRepository<Venue, String> {}
