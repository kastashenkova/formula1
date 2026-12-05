package org.example.e2e.thymeleaf;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import org.example.support.E2ETest;
import org.junit.jupiter.api.Test;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

@E2ETest
class ThymeleafUIE2EIT extends BrowserTestSupport {

    // login/logout scenario
    @Test
    void correctPassword_ShouldRedirectToRacesPage() {
        loginAs("astashenkova.katya@gmail.com", "admin123");

        assertThat(page.getByRole(AriaRole.HEADING, new Page.GetByRoleOptions().setName("Registered races"))).isVisible();
    }

    @Test
    void wrongPassword_ShouldShowLoginError() {
        page.navigate("/login");
        page.getByLabel("Username").fill("astashenkova.katya@gmail.com");
        page.getByLabel("Password").fill("wrong-password");
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Submit")).click();

        assertThat(page.locator(".notification.is-danger")).hasText("Invalid username or password");
    }

    @Test
    void logout_ShouldShowLogoutSuccessMessage() {
        loginAs("astashenkova.katya@gmail.com", "admin123");

        page.getByText("Logout").click();

        assertThat(page.locator(".notification.is-info")).hasText("You have been logged out");
    }

    // views scenario
    @Test
    void viewAsCards_ShouldSwitchToCardsView() {
        loginAs("ast.katrya@gmail.com", "kateryna123");

        page.getByRole(AriaRole.LINK, new Page.GetByRoleOptions().setName("View as cards")).click();

        assertThat(page.getByRole(AriaRole.LINK, new Page.GetByRoleOptions().setName("View as table"))).isVisible();
    }

    @Test
    void viewAsTable_ShouldBeDefaultView() {
        loginAs("ast.katrya@gmail.com", "kateryna123");

        assertThat(page.getByRole(AriaRole.LINK, new Page.GetByRoleOptions().setName("View as cards"))).isVisible();
        assertThat(page.getByRole(AriaRole.COLUMNHEADER, new Page.GetByRoleOptions().setName("Name"))).isVisible();
    }
}
